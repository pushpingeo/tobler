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
