// Which features a layer's filter keeps (catalogue/config, a layer's `filter`). Two kinds:
//   { field, values: [...] }   the field's value is one of these, exactly (JNCC's offshore designations)
//   { field, contains: "HR" }  the field's value contains this, ignoring case (design D, 7 Dec: RVO's Natura 2000
//                              layer says HR, VR or both in one field; Geoscience Australia's facility types name
//                              several kinds of landfill)
//   { field, any: [filters] }  kept if any one keeps it: the fetch for a layer several checks share (fetchFilter)
// Shared by the check's own count (js/checks.js passes) and the layer fetch (js/datatools.js), so both keep the same.
export function filterKeeps(filter, value) {
  if (!filter?.field) return true;
  // Several checks sharing one layer (js/ntrrun.js fetchFilter): kept if any one of their filters keeps it.
  if (Array.isArray(filter.any)) return filter.any.some((f) => filterKeeps(f, value));
  const v = String(value ?? "");
  if (filter.contains != null) return v.toLowerCase().includes(String(filter.contains).toLowerCase());
  return (filter.values || []).includes(v);
}
