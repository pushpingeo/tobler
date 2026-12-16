// SHA-256 of bytes, as lowercase hex, the same in the browser and Node (Web Crypto). Used where Tobler pins what it reads
// (invariant 15, phase 3): a pinned copy's index and tiles, and a pinned OpenStreetMap release's manifest. No DOM.
export async function sha256Hex(bytes) {
  const buf = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const d = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", buf));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
