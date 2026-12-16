// The briefing's voice: what Tobler holds and checks (invariant 15, phase 3; Rob, 16 Dec 17:37: Tobler owns it).
// Copied from Hugging Face at a fixed revision into Tobler's own R2 bucket `tobler-assets` by
// .github/workflows/assets-setup.yml, which checks every file against the hashes below before uploading, and served by
// tobler-web at /hosted/voice/<folder>/. The page checks each file it downloads against these hashes, not against a
// manifest fetched from the host, so a changed file is refused wherever it came from. A new voice version is a new
// folder and a new entry here, never a changed file. These are the same bytes the atlas copied on 2 Dec (its manifest's
// hashes, checked when this file was written).
export const VOICE = {
  name: "Kokoro-82M v1.0 (ONNX, 8-bit), for Tobler's video briefings",
  folder: "kokoro-82m-v1.0",
  source: { repo: "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX", revision: "1939ad2a8e416c0acfeecc08a694d14ef25f2231" },
  licence: "Apache License 2.0",
  licence_url: "https://www.apache.org/licenses/LICENSE-2.0",
  attribution: "Kokoro-82M by hexgrad; ONNX conversion by onnx-community (Hugging Face).",
  files: [
    { path: "onnx/model_quantized.onnx", bytes: 92361116, sha256: "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478" },
    { path: "config.json", bytes: 44, sha256: "df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f" },
    { path: "tokenizer.json", bytes: 3497, sha256: "77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34" },
    { path: "tokenizer_config.json", bytes: 113, sha256: "be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20" },
    { path: "voices/bf_lily.bin", bytes: 522240, sha256: "5e0ee32ebe64a467124976b14e69590746f1c4ce41a12b587a50c862edfea335" },
    { path: "voices/bm_daniel.bin", bytes: 522240, sha256: "6b3194bbceffb746733cbc22c8f593dd44e401a71d53895a2dca891bc595a1e8" },
  ],
};

// The manifest.json written beside the files in the bucket (the page's quick "does the folder answer" probe reads it).
export const voiceManifest = (copied) => ({ ...VOICE, hosted_by: "Tobler (R2 bucket tobler-assets, served by tobler-web)", copied,
  total_bytes: VOICE.files.reduce((n, f) => n + f.bytes, 0) });
