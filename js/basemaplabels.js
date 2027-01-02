// Latin-only labels on the workspace's basemap (Rob, 15 Dec: "Latin only", after the label comparison).
//
// OpenFreeMap's Positron writes a name in two lines where the feature has a non-Latin name: its Latin form, then the
// local script ("Athens\nΑθήνα"). Each script is a separate set of font files, and the UK start view alone pulls
// Cyrillic, Arabic, Hebrew, Georgian and Tifinagh ranges for labels at its edges: 20 font files, about 1.9 MB, against
// 7 and about 0.7 MB with Latin names only (measured 15 Dec, basemap only, a 390-pixel phone). The UK, the
// Netherlands, Australia and the US look the same either way; elsewhere the local script goes and the
// transliteration stays. Fonts (regular, italic, bold) are kept, so the map's hierarchy doesn't change.
//
// The change is to the style's own expressions, not a new one: wherever a label joins `name:latin` to
// `name:nonlatin`, it keeps `name:latin` alone. Anything else in the style is left as it came.

const isGet = (e, key) => Array.isArray(e) && e[0] === "get" && e[1] === key && e.length === 2;

// ["concat", ["get", "name:latin"], <separator>, ["get", "name:nonlatin"]] → ["get", "name:latin"]
function latinExpr(e) {
  if (!Array.isArray(e)) return e;
  if (e[0] === "concat" && e.length === 4 && isGet(e[1], "name:latin") && isGet(e[3], "name:nonlatin")) return ["get", "name:latin"];
  return e.map(latinExpr);
}

// A copy of the style with every label in Latin script only. Layers without a text field are returned unchanged.
export function latinOnly(style) {
  if (!style || !Array.isArray(style.layers)) return style;
  return {
    ...style,
    layers: style.layers.map((l) => {
      const tf = l.layout?.["text-field"];
      if (tf === undefined) return l;
      const next = latinExpr(tf);
      return JSON.stringify(next) === JSON.stringify(tf) ? l : { ...l, layout: { ...l.layout, "text-field": next } };
    }),
  };
}

// For MapLibre's setStyle(url, { transformStyle }).
export const latinLabels = { transformStyle: (_previous, next) => latinOnly(next) };

// VersaTiles (U18, 19 Dec; on trial behind a switch, js/basemap.js). Its Shortbread tiles have `name` (the local
// name, in its own script), `name_en` and `name_de`, and its styles label with ["get", "name"]. Latin only here
// means what Positron shows: the English name where there is one ("Germany", "The Hague"), else the local name where
// it's written in Latin script (it starts below U+0250, the end of Latin Extended-B: "Łódź", "Linlithgow"), else no
// label. A name with no Latin form drops out rather than pulling a script's fonts (Positron transliterates instead).
const LATIN_END = "\u0250";
const SHORTBREAD_LATIN = ["case", ["has", "name_en"], ["to-string", ["get", "name_en"]],
  ["<", ["to-string", ["get", "name"]], LATIN_END], ["to-string", ["get", "name"]], ""];

function shortbreadExpr(e) {
  if (!Array.isArray(e)) return e;
  if (isGet(e, "name")) return SHORTBREAD_LATIN;
  return e.map(shortbreadExpr);
}

// A copy of a VersaTiles style with Latin-only labels, drawn flat: its styles ask for a globe and a sky, and
// Tobler's workspace map is Web Mercator for display (invariant 2), as Positron is.
export function latinOnlyShortbread(style) {
  if (!style || !Array.isArray(style.layers)) return style;
  const { projection, sky, ...rest } = style;
  return {
    ...rest,
    layers: style.layers.map((l) => {
      const tf = l.layout?.["text-field"];
      if (tf === undefined) return l;
      const next = shortbreadExpr(tf);
      return JSON.stringify(next) === JSON.stringify(tf) ? l : { ...l, layout: { ...l.layout, "text-field": next } };
    }),
  };
}

// The setStyle options for a basemap of js/basemap.js's BASEMAPS, by its id.
export const labelsFor = (id) => (id === "versatiles" ? { transformStyle: (_previous, next) => latinOnlyShortbread(next) } : latinLabels);

// The bold font a style's own glyph server has. Tobler's labels (site names, findings, rings) are drawn with it. They asked
// for OpenFreeMap's name for it on every basemap, which VersaTiles answers with 404, so from 19 Dec to 1 Jan the workspace's
// map had none of them and said nothing (U28).
export function boldFont(style) {
  for (const l of style?.layers || []) for (const f of [l.layout?.["text-font"]].flat(3)) if (typeof f === "string" && /bold/i.test(f)) return f;
  return "Noto Sans Bold";
}
