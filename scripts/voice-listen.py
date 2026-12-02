"""Listens back to the voice samples (scripts/voice-samples.mjs) and writes the page Rob opens to hear them.

Whisper (faster-whisper, base.en, MIT) transcribes each clip; the transcript is compared word by word with what was
meant to be said, after both are normalised (numbers to words, US spellings, punctuation). A low score marks a clip
to listen to first: a garbled word, a wrong number, a name said badly. Whisper is a second pair of ears, not the
judge: names it has never heard come back spelt its own way, and Rob's ear decides.
    python3 scripts/voice-listen.py eval/voice-samples/<date>
"""
import difflib, html, json, os, re, subprocess, sys, wave

import numpy as np
from num2words import num2words

OUT = sys.argv[1]
res = json.load(open(f"{OUT}/results.json"))
# Whisper is the second pair of ears; if it can't run, the page is still written, without the "heard" column.
try:
    from faster_whisper import WhisperModel
    model = WhisperModel("base.en", device="cpu", compute_type="int8")
except Exception as e:  # noqa: BLE001
    print("Whisper didn't start:", e)
    model = None

def samples16k(path):
    # The clip as 16 kHz floats, read here (faster-whisper's own decoder depends on a PyAV version).
    with wave.open(path) as w:
        rate, data = w.getframerate(), np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    n = int(len(data) * 16000 / rate)
    return np.interp(np.linspace(0, len(data) - 1, n), np.arange(len(data)), data).astype(np.float32)

US = {"meters": "metres", "kilometers": "kilometres", "meter": "metre", "kilometer": "kilometre", "center": "centre", "neighbors": "neighbours", "color": "colour"}
def norm(t):
    t = t.lower().replace("–", " ").replace("-", " ").replace("km²", " square kilometres").replace("%", " percent")
    t = re.sub(r"(\d),(\d)", r"\1\2", t)
    t = re.sub(r"\d+(\.\d+)?", lambda m: " " + num2words(float(m.group()) if "." in m.group() else int(m.group()), lang="en") + " ", t)
    words = re.findall(r"[a-z']+", t)
    return [US.get(w, w) for w in words if w not in ("and",)]

for s in res["sets"]:
    for c in s["clips"]:
        heard = ""
        if model:
            try:
                segs, _ = model.transcribe(samples16k(f"{OUT}/{c['file']}"), language="en", beam_size=5)
                heard = " ".join(x.text.strip() for x in segs).strip()
            except Exception as e:  # noqa: BLE001
                print("Whisper failed on", c["file"], e)
        a, b = norm(c["text"]), norm(heard)
        c["heard"] = heard
        c["score"] = round(difflib.SequenceMatcher(None, a, b).ratio(), 3)
        print(f"{c['score']:.2f}  {c['text'][:70]}  |  {heard[:70]}")

# MP3s for the page (WAVs are big); the WAVs are removed.
def mp3(wav):
    out = wav[:-4] + ".mp3"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", f"{OUT}/{wav}", "-ac", "1", "-b:a", "64k", f"{OUT}/{out}"], check=True)
    os.remove(f"{OUT}/{wav}")
    return out
for s in res["sets"]:
    s["file"] = mp3(s["file"])
    for c in s["clips"]:
        c["file"] = mp3(c["file"])
json.dump(res, open(f"{OUT}/results.json", "w"), indent=1)

e = html.escape
low = sorted((c for s in res["sets"] for c in s["clips"]), key=lambda c: c["score"])[:12]
rows = lambda clips: "".join(
    f"<tr class='{'low' if c['score'] < 0.85 else ''}'><td><audio controls preload='none' src='{e(c['file'])}'></audio></td>"
    f"<td>{e(c['text'])}<div class='ps'>{e(c['phonemes'])}</div>{'<div class=unk>Guessed from spelling: ' + e(', '.join(c['unknown'])) + '</div>' if c['unknown'] else ''}</td>"
    f"<td>{e(c['heard'])}</td><td>{c['score']:.2f}</td><td>{c['seconds']:.1f}</td></tr>" for c in clips)
sp = res["speed"]
page = f"""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Voice samples · Tobler</title>
<style>body{{font:15px/1.45 system-ui,sans-serif;margin:24px auto;max-width:1100px;padding:0 16px;color:#15303c}}h1{{font-size:22px}}
table{{border-collapse:collapse;width:100%;margin:8px 0 28px}}td,th{{border-top:1px solid #dde5e8;padding:6px 8px;vertical-align:top;text-align:left}}
.ps{{font-size:12px;color:#6b8590;margin-top:2px}}.unk{{font-size:12px;color:#a35a00}}tr.low td{{background:#fff6e5}}audio{{width:220px}}.big audio{{width:100%}}</style></head><body>
<h1>The briefing's voice: samples</h1>
<p>Made {e(res['made'][:16].replace('T', ' '))} UTC from the hosted model ({e(res['model']['base'])}), through the same code the page runs: Tobler's own text-to-sound step (no eSpeak), Kokoro-82M, the vendored WebAssembly runtime. Each line was transcribed back by Whisper and compared with what was meant; <b>orange rows scored under 0.85: listen to those first</b>. Whisper spells names its own way, so a name can score low and sound right.</p>
<p>Speed on the runner: {sp['voiced_seconds']:.0f} s of speech in {sp['took_seconds']:.0f} s, {sp['real_time_factor']}× real time, one thread. The voice speaks at {res['words_per_second']} words a second (the page estimates {2.45} until it has clips).</p>
<h2>Lowest scores</h2><table><tr><th></th><th>Meant</th><th>Heard (Whisper)</th><th>Score</th><th>s</th></tr>{rows(low)}</table>
""" + "".join(f"<h2>{e(s['title'])}</h2><div class='big'><audio controls preload='none' src='{e(s['file'])}'></audio></div><p>{s['seconds']} s</p>"
              f"<table><tr><th></th><th>Meant</th><th>Heard (Whisper)</th><th>Score</th><th>s</th></tr>{rows(s['clips'])}</table>" for s in res["sets"]) + "</body></html>"
open(f"{OUT}/index.html", "w").write(page)
print("page:", f"{OUT}/index.html")
