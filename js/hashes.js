// SHA-256 of bytes, as lowercase hex, the same in the browser and Node (Web Crypto). Used where Tobler pins what it reads
// (invariant 15, phase 3): a pinned copy's index and tiles, and a pinned OpenStreetMap release's manifest. No DOM.
export async function sha256Hex(bytes) {
  const buf = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const d = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", buf));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
export const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
// A text's id: the first 16 bytes of its SHA-256, base64url (22 characters). What a stored run is named by, and what a kept run
// record is named by in the account and known again by in the browser: one maker, or a moved copy would never match.
export const textId = async (text) => b64url(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).subarray(0, 16));
// A stable 8-character hash (FNV-1a), the same in Node and the browser: what a run records next to a file's version label, so
// an edit without a new label still shows.
export function hash8(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
