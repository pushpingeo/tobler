// Licence classes, from the licence text as the publisher states it (quoted verbatim by the atlas).
// Rule (Rob, 17 Nov): Tobler doesn't use data under Esri's Master License Agreement unless the person says they hold
// an Esri licence; open licences are preferred; data whose licence isn't stated can be used but is flagged.
//   open          CC BY, CC0, OGL, ODbL, public domain, US government works, NASA open data…
//   esri-mla      Esri Master License Agreement (Living Atlas copies): excluded by default
//   non-commercial  stated as non-commercial only (e.g. WDPA): excluded by default, like Esri's; the person can switch
//                 it on in settings if their use allows it (Rob, 18 Nov)
//   share-alike   CC BY-SA and the like: open, but what's made from it must be shared on the same terms. On by default,
//                 with a setting to switch it off (Rob, 13 Dec, from the Dutch water boards' CC BY-SA flood defences).
//                 ODbL (OpenStreetMap) stays open: its share-alike binds databases made from it, while maps and reports
//                 are produced works that need attribution only.
//   unknown       not stated, in whatever words the catalogue says so, or given only as a link Tobler doesn't recognise
//                 (F3, 22 Dec: a bare address says where the terms are, not what they are)
//   stated        stated but not recognised: shown verbatim, check before commercial use
const OPEN = /creative commons|\bcc[- ]?by\b|\bcc0\b|\bcc-?zero\b|open government licen[cs]e|\bOGL\b|\bODbL\b|open database licen[cs]e|public domain|no (known )?restrictions|U\.?S\.? government work|work of the U\.?S\.? federal government|NASA.{0,40}open|open data (policy|licen[cs]e)|licence ouverte|etalab|datenlizenz deutschland|\bDL-DE\b|\bPDDL\b|free and open/i;
const ESRI_MLA = /esri master licen[cs]e agreement|esri master agreement/i;
// An open licence that's qualified, held back or switched off isn't confirmed open (cold-eyes review, 10 Dec): no
// derivatives, a carve-out ("except third party data", "may not be reused") or a negated grant ("public domain
// dedication does not apply"). It reads as stated: shown verbatim, check before commercial use.
const QUALIFIED = /\bND\b|no[- ]?deriv|\bexcept\b|\bexcluding\b|\bmay not\b|\bmust not\b|\bnot (be )?(re-?)?used\b|\b(does|do) not apply\b/i;
const SHARE_ALIKE = /\bBY[- ]SA\b|share[- ]?alike|\bCC[- ]?BY[- ]?SA\b|naamsvermelding[- ]gelijk ?delen/i;
const NONCOMM = /non-?commercial|not for commercial|no commercial use|commercial use (is )?(not permitted|prohibited|not allowed)|\bNC\b(?=[- ]|$)|cc[- ]by[- ]nc/i;

const NOT_STATED = /^(?:(?:the )?licen[cs]e )?(?:is |was )?(?:not (?:stated|specified|given|provided|known|available|recorded)|unstated|unspecified|unknown|none|no licen[cs]e(?: (?:stated|specified|given|provided))?|n\/a|-)(?: (?:by|on|in) the [\w' ]{1,40})?[.\s]*$/i;
// Licence deeds by their address, in the name's words, so a link to one reads as the licence it is.
const DEEDS = [
  [/(?:https?:\/\/)?(?:www\.)?creativecommons\.org\/licen[cs]es\/(by(?:-(?:nc|nd|sa))*)(?:\/(\d(?:\.\d)?))?[^\s;,)]*/gi, (m, k, v) => `CC ${k.toUpperCase()}${v ? ` ${v}` : ""}`],
  [/(?:https?:\/\/)?(?:www\.)?creativecommons\.org\/publicdomain\/zero[^\s;,)]*/gi, () => "CC0"],
  [/(?:https?:\/\/)?(?:www\.)?creativecommons\.org\/publicdomain\/mark[^\s;,)]*/gi, () => "public domain"],
  [/(?:https?:\/\/)?(?:www\.)?nationalarchives\.gov\.uk\/doc\/open-government-licen[cs]e(?:\/version\/(\d))?[^\s;,)]*/gi, (m, v) => `Open Government Licence${v ? ` v${v}.0` : ""}`],
  [/(?:https?:\/\/)?(?:www\.)?opendatacommons\.org\/licen[cs]es\/(odbl|pddl)[^\s;,)]*/gi, (m, k) => (/odbl/i.test(k) ? "ODbL" : "PDDL")],
];
const LINK_ONLY = /^(?:licen[cs]e:?\s*|see:?\s*)?<?(?:https?:\/\/|www\.)\S+$/i;

export function classifyLicence(text) {
  const given = String(text || "").trim();
  const t = DEEDS.reduce((x, [re, to]) => x.replace(re, to), given);
  if (!t || NOT_STATED.test(t)) return { class: "unknown", short: "licence not stated" };
  if (LINK_ONLY.test(t)) return { class: "unknown", short: `licence given only as a link: ${shorten(given)}`, link: true };
  if (ESRI_MLA.test(t)) return { class: "esri-mla", short: "Esri Master License Agreement" };
  if (NONCOMM.test(t)) return { class: "non-commercial", short: shorten(t) };
  if (QUALIFIED.test(t)) return { class: "stated", short: shorten(t) };
  if (SHARE_ALIKE.test(t) && !/\bODbL\b|open database licen[cs]e/i.test(t)) return { class: "share-alike", short: shorten(t) };
  if (OPEN.test(t)) return { class: "open", short: shorten(t) };
  return { class: "stated", short: shorten(t) };
}

// A licence's name alone, for a line a person reads (10 Dec): the catalogue's licence strings carry curation notes
// ("accepted for screening, Rob, 24 Nov 2026…", "stated on the department's record"), which belong in the record and
// the data pack's lineage, not on a flag's source line. Cut at the first note.
export function licenceName(text) {
  return String(text || "").split(/ \(|: |; |, stated\b|, linked\b| as stated\b| - https?:/)[0].replace(/[.,]\s*$/, "").trim();
}

const shorten = (t) => (t.length > 140 ? t.slice(0, 139) + "…" : t);

// What the analyst is told about each class.
export const LICENCE_NOTE = {
  open: "open licence",
  "esri-mla": "Esri Master License Agreement: only for people who hold an Esri licence",
  "non-commercial": "non-commercial use only: used because the person switched on non-commercial data; never in commercial work",
  "share-alike": "open, share-alike: maps and data made from it carry the same licence; switched off in settings by people who can't share their work that way",
  unknown: "licence not stated by the publisher",
  stated: "licence stated but not a standard open one: not confirmed for commercial use",
};

// Whether a licence class may be used, given the person's settings: { esri: bool, nonCommercial: bool, shareAlike: bool }.
// Share-alike is on unless switched off (shareAlike false); a host that doesn't say keeps it on.
// Returns null when allowed, or the reason it's left out.
export function licenceBlock(cls, allow = {}) {
  if (cls === "esri-mla" && !allow.esri) return "Esri Master License Agreement: only for people who hold an Esri licence (a setting)";
  if (cls === "non-commercial" && !allow.nonCommercial) return "non-commercial licence (e.g. WDPA): left out unless switched on in settings for non-commercial use";
  if (cls === "share-alike" && allow.shareAlike === false) return "share-alike licence (CC BY-SA): left out, as share-alike data is switched off in settings";
  return null;
}
