// What a place's id may look like (F102, 18 Dec). One rule for the page, the drawing tool and the account's store:
// page-made ids are UUIDs (Terra Draw's own), MCP's desk makes `m<n>-…`, and the account store makes `pl_…`.
// Terra Draw's default rule accepted only 36-character ids, so a place made through MCP was dropped, with no message,
// when the page opened the account.
export const PLACE_ID = /^(pl_[A-Za-z0-9_-]{22}|m\d{1,6}-[a-z0-9]{4,16}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
export const isPlaceId = (id) => typeof id === "string" && PLACE_ID.test(id);

// A new UUID v4 for the drawing tool's own shapes (a place being drawn, handles, midpoints).
export function newUuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// The drawing tool's id rule: makes UUIDs, accepts any place id.
export const drawIdStrategy = { getId: newUuid, isValidId: isPlaceId };
