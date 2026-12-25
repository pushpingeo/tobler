// An address from a record, fit to be a link's: http or https only, else null. A shared link's record comes from whoever made
// it, and "javascript:" in a link would run in Tobler's own page (25 Dec 2026).
export const webLink = (u) => (typeof u === "string" && /^https?:\/\//i.test(u) ? u : null);
