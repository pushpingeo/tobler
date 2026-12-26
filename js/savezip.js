// Saves a set of files as one zip from the browser: the analysis's data pack (js/runbar.js) and a project's sites
// (js/sitespack.js). files: { path: text or bytes }. → { bytes, name, size (in words) }
export async function saveZip(name, files) {
  const { zipSync, strToU8 } = await import("./vendor/datapack.js");
  // A map is a picture already squeezed (a JPEG in a PDF): squeezing it again only takes time.
  const zip = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : k.endsWith(".pdf") ? [v, { level: 0 }] : v])), { level: 6 });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
  a.download = `${name}.zip`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  const kb = Math.max(1, Math.round(zip.length / 1024));
  return { bytes: zip.length, name: a.download, size: kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB` };
}
