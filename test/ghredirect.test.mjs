// github.io sends visitors to tobler-web (Rob, 4 Dec 23:48), keeping the path, query and the run in the hash.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ROOT = new URL("..", import.meta.url).pathname;
const PAGES = ["index.html", "report.html", "series.html", "sheet.html", "video.html", "workspace.html", "data.html"];
const go = (page, href) => {
  const src = readFileSync(ROOT + page, "utf8").match(/<script>(\/\* github\.io moves[\s\S]*?)<\/script>/)?.[1];
  assert.ok(src, `${page} has the redirect`);
  const u = new URL(href); let to = null;
  new Function("location", src.replace(/\(location\);$/, "(location);"))({ hostname: u.hostname, pathname: u.pathname, search: u.search, hash: u.hash, replace: (x) => { to = x; } });
  return to;
};
for (const p of PAGES) go(p, "https://asktobler.com/");
assert.equal(go("index.html", "https://pushpingeo.github.io/tobler/"), "https://tobler-web.robdunfey.workers.dev/");
assert.equal(go("index.html", "https://pushpingeo.github.io/tobler"), "https://tobler-web.robdunfey.workers.dev");
assert.equal(go("report.html", "https://pushpingeo.github.io/tobler/report.html?u=metric&p=x#abc"), "https://tobler-web.robdunfey.workers.dev/report.html?u=metric&p=x#abc");
assert.equal(go("video.html", "https://pushpingeo.github.io/tobler/video?u=imperial#run"), "https://tobler-web.robdunfey.workers.dev/video?u=imperial#run");
assert.equal(go("index.html", "https://pushpingeo.github.io/tobler/?stay=1"), null, "?stay=1 stays");
assert.equal(go("index.html", "https://pushpingeo.github.io/tobler/?a=1&stay=1#x"), null);
assert.notEqual(go("index.html", "https://pushpingeo.github.io/tobler/?stay=10"), null);
assert.equal(go("index.html", "https://asktobler.com/"), null, "no redirect anywhere else");
assert.equal(go("report.html", "https://tobler-web.robdunfey.workers.dev/report"), null);
assert.ok(!readFileSync(ROOT + "oauth.html", "utf8").includes("github.io moves"), "oauth.html stays put for ArcGIS sign-in");
console.log("github.io redirect tests pass");
