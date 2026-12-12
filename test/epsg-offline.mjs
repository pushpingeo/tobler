// The live EPSG registry, offline: every question must be answered by Tobler's pinned copy (data/ref/epsg/), and any
// that reaches here is logged and refused. Tests run on the copy, so they test the registry's real records.
export const liveAsked = [];
export const offline = () => async ({ path, query }) => {
  liveAsked.push(query && Object.keys(query).length ? `${path}?${new URLSearchParams(query)}` : path);
  throw new Error(`offline: ${path} isn't in Tobler's pinned copy of the EPSG registry`);
};

// Tobler's pinned copy with some records changed, for a test that needs the registry to say something it doesn't
// (only grid transformations cover a place, say). Pass as host.epsgSnapshot; edit(records) changes them in place.
import { loadSnapshot } from "../js/epsgsnapshot.js";
export const editedCopy = (edit) => async () => {
  const s = await loadSnapshot();
  const records = structuredClone(s.records);
  edit(records);
  return { ...s, records };
};
// Only these operations listed between two CRSs (the registry's own records otherwise).
export const onlyOps = (a, b, codes) => editedCopy((r) => {
  for (const k of [`Transformation/crs?sourceCRSCode=${a}&targetCRSCode=${b}`, `Transformation/crs?sourceCRSCode=${b}&targetCRSCode=${a}`]) {
    if (r[k]) r[k] = { ...r[k], Results: r[k].Results.filter((x) => codes.includes(x.Code)) };
  }
});
// Only one grid operation listed between two CRSs, naming a grid file Tobler doesn't hold: a place where nothing
// Tobler can apply covers.
export const onlyUnheldGrid = (a, b, code) => editedCopy((r) => {
  for (const k of [`Transformation/crs?sourceCRSCode=${a}&targetCRSCode=${b}`, `Transformation/crs?sourceCRSCode=${b}&targetCRSCode=${a}`]) {
    if (r[k]) r[k] = { ...r[k], Results: r[k].Results.filter((x) => x.Code === code) };
  }
  const t = r[`Transformation/${code}`];
  r[`Transformation/${code}`] = { ...t, ParameterValues: t.ParameterValues.map((p) => ({ ...p, ParamValueFileRef: p.ParamValueFileRef ? "not_held.gsb" : p.ParamValueFileRef })) };
});
