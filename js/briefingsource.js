// One briefing for one record, the same on every page that makes it: the video page plays it, the report page
// voices it ahead (js/voiceclient.js), and both must say exactly the same sentences or the stored clips won't match.
// get(path) fetches one of Tobler's own files through the page's version stamps.
import * as turf from "./vendor/turf.js";
import { buildBriefing, briefingLines, skillVersion } from "./briefing.js";
import { checkBriefing } from "./briefingcheck.js";

export async function makeBriefing(record, { get, units, secondsOf = null, voiced = false }) {
  const site = record.features.find((f) => f.properties?.role === "site" && f.geometry);
  const skill = await (await get("skills/video-briefing/SKILL.md")).text();
  const countries = await get("data/ref/countries.json").then((x) => x.json()).catch(() => null);
  let inCountry = null;
  if (site && countries) {
    const centre = turf.centroid(site);
    inCountry = countries.features.find((c) => { try { return turf.booleanPointInPolygon(centre, c); } catch { return false; } }) || null;
  }
  const lines = briefingLines(skill), version = skillVersion(skill), country = inCountry?.properties.name || null;
  const build = (opts = {}) => {
    const briefing = buildBriefing(record, { lines, units, country, version, ...opts });
    return { briefing, check: checkBriefing(briefing, record) };
  };
  return { ...build({ secondsOf, voiced }), build, site, inCountry };
}

// Every sentence the voice says, in order.
export const sentencesOf = (briefing) => briefing.scenes.flatMap((s) => s.sentences.map((x) => x.text));
