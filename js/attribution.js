// Attribution: the statements the data's licences ask for, wherever the data is shown (3 Dec 2026; a user's report:
// "as you are using data from Open Government licence, copyright statements are required").
// Rules, in order, per source:
//   1. The publisher's own statement, verbatim, where the atlas records one (`attribution` from get_dataset). The OGL
//      asks for the provider's statement when it gives one.
//   2. OpenStreetMap (ODbL): "© OpenStreetMap contributors".
//   3. Open Government Licence with no statement of the provider's: the OGL's own wording, once.
//   4. Anything else (CC BY, public domain, a licence that's stated but not standard, or none stated): the layer and its
//      publisher, with the licence as stated. Credit is never wrong, and CC BY asks for it.
// Nothing here decides which data is used (js/licence.js does); this only says who to credit.
import { classifyLicence } from "./licence.js";
import { BASEMAP_CREDIT } from "./basemap.js";

export const OGL_LINE = "Contains public sector information licensed under the Open Government Licence v3.0.";
export const OSM_LINE = "© OpenStreetMap contributors (ODbL).";
export const BASEMAP_LINE = `Basemap ${BASEMAP_CREDIT}`;

const isOSM = (s) => /openstreetmap/i.test(`${s.publisher || ""} ${s.dataset || ""}`) || /\bODbL\b|open database licen[cs]e/i.test(s.licence || "");
export const isOGL = (licence) => /open government licen[cs]e|\bOGL\b/i.test(licence || "") && !/canada/i.test(licence || "");
const clean = (t) => String(t || "").replace(/\s+/g, " ").trim();
const stop = (t) => (/[.!?]$/.test(t) ? t : `${t}.`);

// sources: [{ dataset, publisher, licence, atlas_id?, attribution? }]. attributions: Map(atlas id → the publisher's
// statement), for statements looked up after the run (the atlas): by the layer, never its title (the entity, step 4). Returns [{ text, publishers: [..], from }] in a steady order:
// publishers' own statements, then OpenStreetMap, then the OGL line, then credits.
export function attributionLines(sources, { attributions = null } = {}) {
  const own = new Map(), credits = new Map();
  let osm = false, oglBare = [];
  for (const s of sources || []) {
    const pub = clean(s.publisher);
    const stated = clean(s.attribution || (s.atlas_id ? attributions?.get?.(s.atlas_id) : null));
    if (stated) {
      const k = stop(stated);
      if (!own.has(k)) own.set(k, new Set());
      if (pub) own.get(k).add(pub);
      continue;
    }
    if (isOSM(s)) { osm = true; continue; }
    if (isOGL(s.licence)) { if (pub && !oglBare.includes(pub)) oglBare.push(pub); else if (!pub) oglBare.push(""); continue; }
    const cls = classifyLicence(s.licence);
    const lic = cls.link ? `licence given only as a link: ${clean(s.licence)}` : cls.class === "unknown" ? "licence not stated" : clean(s.licence).replace(/\.$/, "");
    const k = `${pub || "Publisher not stated"}|${lic}`;
    if (!credits.has(k)) credits.set(k, { publisher: pub, licence: lic, layers: [] });
    if (s.dataset && !credits.get(k).layers.includes(clean(s.dataset))) credits.get(k).layers.push(clean(s.dataset));
  }
  const out = [];
  for (const [text, pubs] of own) out.push({ text, publishers: [...pubs], from: "publisher" });
  if (osm) out.push({ text: OSM_LINE, publishers: ["OpenStreetMap contributors"], from: "licence" });
  if (oglBare.length) {
    const pubs = oglBare.filter(Boolean);
    // An OGL statement already said by a publisher's own line needn't be said twice, but the publishers still get named.
    out.push({ text: pubs.length ? `${OGL_LINE} Source: ${pubs.join(", ")}.` : OGL_LINE, publishers: pubs, from: "licence" });
  }
  for (const c of credits.values()) {
    const what = c.layers.length ? `${c.layers.join("; ")}: ` : "";
    out.push({ text: stop(`${what}${c.publisher || "Publisher not stated"} (${c.licence})`), publishers: c.publisher ? [c.publisher] : [], from: "credit" });
  }
  return out;
}

// The map's credits: short, one string, for the map's own credits control. Long publisher statements are summarised
// (who, and that the full wording is in the report); the OGL and OpenStreetMap lines are said in full.
export function mapCredits(sources, { max = 4 } = {}) {
  if (!sources?.length) return "";
  const lines = attributionLines(sources);
  const parts = [];
  const pubs = new Set();
  const ogl = sources.some((s) => isOGL(s.licence));
  let osm = false;
  for (const l of lines) {
    if (l.text === OSM_LINE) { osm = true; continue; }
    // A publisher's own statement that names the OGL or Crown copyright: credit the publisher; the report has the words.
    for (const p of l.publishers) pubs.add(p);
  }
  const names = [...pubs].sort((a, b) => a.localeCompare(b));
  if (names.length) parts.push(`Data: ${names.slice(0, max).join(", ")}${names.length > max ? ` and ${names.length - max} more` : ""}`);
  if (ogl) parts.push("contains public sector information licensed under the Open Government Licence v3.0");
  if (osm) parts.push("© OpenStreetMap contributors");
  parts.push("sources and licences in each analysis's report");
  return parts.join("; ");
}

// The publishers' own statements, from the atlas (get_dataset's `attribution`, verbatim), for sources with an atlas id:
// Map(atlas id → statement), never by title (the entity, step 4). A source the atlas can't answer for keeps the licence's own wording (rules 2 to 4).
export async function lookUpAttributions(sources, atlas, { n = 6, timeoutMs = 8000, layers = null } = {}) {
  // The run's own kept records first (invariant 15); only a layer the run didn't keep asks the atlas.
  const out = new Map();
  const all = [...new Map((sources || []).filter((s) => s.atlas_id).map((s) => [s.atlas_id, s])).values()];
  for (const s of all) { const a = layers?.[s.atlas_id] && clean(layers[s.atlas_id].attribution); if (a) out.set(s.atlas_id, a); }
  const want = all.filter((s) => !layers?.[s.atlas_id]);
  let i = 0;
  const worker = async () => {
    while (i < want.length) {
      const s = want[i++];
      try {
        const d = await Promise.race([atlas("get_dataset", { id: s.atlas_id }), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), timeoutMs))]);
        const a = clean(d?.attribution);
        if (a) out.set(s.atlas_id, a);
      } catch { /* the licence's own wording stands */ }
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, want.length) }, worker));
  return out;
}
