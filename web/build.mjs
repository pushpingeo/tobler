// Builds web/dist: the files the site serves, from what git tracks, less what only the repo needs.
// node web/build.mjs   (from the repo root or web/)
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { releaseFromGit } from "../scripts/release-of.mjs";
import { PAGES } from "../scripts/pages.mjs";
import { BASEMAP, BASEMAPS, WORKSPACE_DEFAULT } from "../js/basemap.js";

const web = dirname(fileURLToPath(import.meta.url));
const root = join(web, "..");
const dist = join(web, "dist");

// Never served: the evaluation set (answer sheets), build and test code, the Workers, notes, repo plumbing, and any
// skill the model reads (B3, 5 Dec): only the ones code runs in the page stay served (js/skillref.js PUBLIC_SKILLS).
const SKIP = [/^skills\/(?!(developable-area|video-briefing|cartography)\/)/, /^eval\//, /^scripts\//, /^test\//, /^worker\//, /^web\//, /^mcp\//, /^docs\//, /^\.github\//, /^\./,
  /^CLAUDE\.md$/, /^README\.md$/, /^package(-lock)?\.json$/, /^_headers$/, /^data\/eval_set\.csv$/];
const MAX = 25 * 1024 * 1024; // Workers static assets: 25 MiB a file

export function served(files) { return files.filter((f) => !SKIP.some((re) => re.test(f))); }

// Which version a page is (H6, 14 Dec; js/release.js): a tag in its head, read by pageRelease(). Only the built copy
// carries it, so a checkout's pages read "local".
export function withRelease(html, release) {
  const tag = `<meta name="tobler-release" content="${String(release).replace(/[^\w .-]/g, "")}">`;
  const out = html.replace(/<meta name="tobler-release"[^>]*>\n?/g, "").replace(/<head>\n?/i, (h) => `${h}${tag}\n`);
  if (!out.includes(tag)) throw new Error("no <head> to put the release in");
  return out;
}

// ---- Bundles (H16, 15 Dec): the five pages' code, built for the served copy only ------------------------------------
// One esbuild run over the pages' entry modules: ESM with code splitting (shared chunks; dynamic imports stay lazy),
// minified, names kept (an error's or class's name still reads), linked source maps. Target "esnext": the bundle uses
// the same syntax the source already ships, so no browser loses the page. The repo's own pages stay unbundled (local
// work, route-local browser checks, the MCP image); scripts/stamp.mjs still stamps them.
// Output sits in js/ itself, not a subfolder: modules find data by new URL("../data/…", import.meta.url).
// Invariant 6: only files in this repo go in. The two vendored aliases resolve to js/vendor/ as the import map does;
// any other bare import fails the build, so an npm package can't arrive unvendored. "node:" imports are Node-only
// paths that the page never reaches (left as they are, as today).
export const ALIASES = { "@turf/turf": "js/vendor/turf.js", "osmtogeojson": "js/vendor/osmtogeojson.js" };

export async function bundle(root, outdir) {
  const esbuild = await import("esbuild");
  const vendoredOnly = {
    name: "vendored-only",
    setup(b) {
      b.onResolve({ filter: /^[^./]/ }, (a) => {
        if (a.path.startsWith("node:")) return { path: a.path, external: true };
        if (ALIASES[a.path]) return { path: join(root, ALIASES[a.path]) };
        return { errors: [{ text: `${a.path} isn't vendored: pages load only files in this repo (invariant 6)` }] };
      });
    },
  };
  const r = await esbuild.build({
    entryPoints: PAGES.map((p) => join(root, p.entry)), absWorkingDir: root,
    bundle: true, splitting: true, format: "esm", target: "esnext", minify: true, keepNames: true,
    sourcemap: "linked", outdir: join(outdir, "js"), entryNames: "app-[name]-[hash]", chunkNames: "app-[hash]",
    metafile: true, plugins: [vendoredOnly], logLevel: "warning", legalComments: "none",
  });
  const rel = (f) => f.replace(/\\/g, "/").replace(/^.*?\/?js\//, "js/");
  const outs = Object.fromEntries(Object.entries(r.metafile.outputs).filter(([f]) => f.endsWith(".js")).map(([f, o]) => [rel(f), o]));
  // Each page's entry and every chunk it imports statically, at any depth (preloaded; dynamic ones stay lazy).
  const pages = {};
  for (const p of PAGES) {
    const [entry] = Object.entries(outs).find(([, o]) => o.entryPoint === p.entry);
    const seen = new Set();
    const walk = (f) => { for (const i of outs[f].imports) if (i.kind === "import-statement" && !i.external && !seen.has(rel(i.path))) { seen.add(rel(i.path)); walk(rel(i.path)); } };
    walk(entry);
    pages[p.page] = { entry, preload: [...seen].sort() };
  }
  const inputs = new Set(Object.keys(r.metafile.inputs).map((f) => f.replace(/\\/g, "/")));
  const bytes = Object.values(outs).reduce((s, o) => s + o.bytes, 0);
  return { pages, inputs, files: Object.keys(outs), bytes };
}

// A page as served with its bundle: the module script points at the bundled entry, each static chunk is preloaded
// (the phone asks for all of them at once, not one import after another), the import map keeps only modules still
// loaded unbundled (the voice's worker and Kokoro, reached by import.meta.resolve), MapLibre is deferred (deferred and
// module scripts run in document order, so it's there before the page's code runs), and the basemap's host is
// connected to early.
export function bundledPage(html, { entry, preload }, inputs) {
  let out = html.replace(/<script type="module" src="js\/[\w/-]+\.js(\?v=[^"]*)?"><\/script>/, () => `<script type="module" src="${entry}"></script>`);
  if (!out.includes(`src="${entry}"`)) throw new Error("no module script to point at the bundle");
  out = out.replace(/<script type="importmap">\n?([\s\S]*?)<\/script>/, (m, body) => {
    const map = JSON.parse(body);
    const keep = Object.fromEntries(Object.entries(map.imports || {}).filter(([k, v]) => {
      const f = (ALIASES[k] || v).replace(/^\.\//, "").split("?")[0];
      return !inputs.has(f);
    }));
    return `<script type="importmap">\n${JSON.stringify({ imports: keep }, null, 1)}\n</script>`;
  });
  out = out.replace(/<script src="js\/vendor\/maplibre-gl\.js"><\/script>/, '<script defer src="js/vendor/maplibre-gl.js"></script>');
  // The basemap's host, connected to early: VersaTiles for the workspace (its live map), OpenFreeMap for the pages
  // whose maps are outputs (js/basemap.js).
  const host = new URL(/app-workspace-/.test(entry) ? BASEMAPS[WORKSPACE_DEFAULT].url : BASEMAP).origin;
  const links = [...(/maplibre-gl\.js/.test(out) ? [`<link rel="preconnect" href="${host}" crossorigin>`] : []),
    `<link rel="modulepreload" href="${entry}">`, ...preload.map((f) => `<link rel="modulepreload" href="${f}">`)];
  out = out.replace(/(<script[^>]*maplibre-gl\.js"><\/script>\n|<script type="importmap">)/, (m) => m.startsWith("<script type") ? `${links.join("\n")}\n${m}` : `${m}${links.join("\n")}\n`);
  if (!out.includes('rel="modulepreload"')) throw new Error("no place for the preloads");
  // Every script a built page loads is this site's own (invariant 6).
  for (const m of out.matchAll(/<(?:script|link)[^>]*(?:src|href)="(https?:)?\/\/([^"/]+)/g)) {
    if (!/rel="preconnect"/.test(m[0])) throw new Error(`a built page loads from another host: ${m[0]}`);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = served(execFileSync("git", ["ls-files", "-z"], { cwd: root }).toString().split("\0").filter(Boolean));
  rmSync(dist, { recursive: true, force: true });
  let bytes = 0;
  for (const f of files) {
    const size = statSync(join(root, f)).size;
    if (size > MAX) throw new Error(`${f} is ${size} bytes, over the 25 MiB asset limit`);
    bytes += size;
    mkdirSync(dirname(join(dist, f)), { recursive: true });
    cpSync(join(root, f), join(dist, f));
  }
  cpSync(join(web, "_headers"), join(dist, "_headers"));
  const release = releaseFromGit(root);
  const built = await bundle(root, dist);
  const pages = files.filter((f) => /\.html$/.test(f));
  for (const f of pages) {
    let html = readFileSync(join(dist, f), "utf8");
    if (built.pages[f]) html = bundledPage(html, built.pages[f], built.inputs);
    writeFileSync(join(dist, f), withRelease(html, release));
  }
  console.log(`web/dist: ${files.length} files, ${(bytes / 1e6).toFixed(1)} MB; release ${release} in ${pages.length} pages`);
  console.log(`bundles: ${built.files.length} files, ${(built.bytes / 1e6).toFixed(2)} MB for ${Object.keys(built.pages).length} pages (${Object.entries(built.pages).map(([p, x]) => `${p} ${1 + x.preload.length}`).join(", ")})`);
}
