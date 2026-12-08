// The docs' list of pages (8 Dec 2026), and the side list every docs page shows. One list, so adding a page is one
// line here, one file from docs/help-skill-template.html and an entry in help/watch.json (what the page was written
// from: scripts/docs-watch.mjs); test/help.test.mjs checks each page exists, is kept out of search engines and is
// linked from help/index.html. status "stub" marks a page that says what's coming and no more.
// sub: listed under the page above it. No figure or rule lives here: pages state those, from the code.
export const SECTIONS = [
  { title: "Start", pages: [
    { file: "index.html", label: "Overview" },
  ] },
  { title: "Concepts", pages: [
    { file: "concepts.html", label: "How Tobler works" },
    { file: "method.html", label: "Why you can check an answer" },
    { file: "countries.html", label: "How countries work" },
    { file: "gis.html", label: "For GIS specialists" },
  ] },
  { title: "Skills", pages: [
    { file: "places.html", label: "Finding and marking a site", status: "stub" },
    { file: "constraints-screen.html", label: "Constraints screen" },
    { file: "flags.html", label: "How the flags work", sub: true },
    { file: "checks.html", label: "What's checked, by country", sub: true },
    { file: "developable-area.html", label: "Developable area" },
    { file: "contamination.html", label: "Contamination desk study", status: "stub" },
  ] },
  { title: "Results", pages: [
    { file: "outputs.html", label: "Report, briefing and data pack", status: "stub" },
  ] },
  { title: "Use Tobler from", pages: [
    { file: "mcp.html", label: "Claude or ChatGPT" },
  ] },
];

export const PAGES = SECTIONS.flatMap((s) => s.pages);

export function navHtml(current) {
  const item = (p) => `<li${p.sub ? ' class="sub"' : ""}><a href="${p.file}"${p.file === current ? ' aria-current="page"' : ""}>${p.label}${p.status === "stub" ? '<span class="soon">to come</span>' : ""}</a></li>`;
  const body = SECTIONS.map((s) => `<h2>${s.title}</h2><ul>${s.pages.map(item).join("")}</ul>`).join("");
  return `<details><summary>Docs: all pages</summary>${body}</details>`;
}

// In the page: fill <nav id="docs-nav">. The list is open on a wide screen and folded on a phone.
if (typeof document !== "undefined") {
  const nav = document.getElementById("docs-nav");
  if (nav) {
    const current = location.pathname.split("/").pop() || "index.html";
    nav.innerHTML = navHtml(current.includes(".") ? current : `${current}.html`);
    const d = nav.querySelector("details");
    const wide = matchMedia("(min-width: 861px)");
    const set = () => { d.open = wide.matches; };
    set();
    wide.addEventListener("change", set);
  }
}
