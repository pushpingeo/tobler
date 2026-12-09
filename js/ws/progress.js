// The progress card while a screen runs: how long it usually takes and where it has got to.
import { activityFor } from "../converse.js";
import { W, $, store } from "./state.js";
import { el, activity } from "./chat.js";
import { showRunOnMap, clearFindings } from "./map.js";
import { statementOf } from "../statement.js";

// ---- screening progress: how long it usually takes, and where it's got to ----------------------
// A screen takes a minute or two, so the reply shows it at once: an estimate from this browser's recent screens
// (by setting), a bar driven by the run's steps and the time so far, and the step in hand. A proxy, not a promise.
const TYPICAL_S = { offshore: 70, onshore: 100, inside: 45, study: 35 };
const timesKey = "screenTimes";
const pastTimes = () => { try { return JSON.parse(store.get(timesKey) || "{}"); } catch { return {}; } };
function estimateFor(kind) {
  const past = pastTimes()[kind] || [];
  if (past.length >= 2) {
    const sorted = [...past].sort((a, b) => a - b);
    return { secs: sorted[Math.floor(sorted.length / 2)], basis: `from your last ${past.length} screens` };
  }
  return { secs: TYPICAL_S[kind], basis: kind === "inside" ? "typical inside an area" : kind === "study" ? "typical for a desk study" : `typical for an ${kind} site` };
}
const fmtSecs = (s) => (s < 75 ? `${Math.max(10, Math.round(s / 5) * 5)} seconds` : `${Math.round((s / 60) * 2) / 2} minutes`.replace(".5 ", "½ ").replace(/^1 minutes/, "1 minute"));
function startProgress(ev) {
  stopProgress(null);
  const kind = ev.study ? "study" : ev.inside ? "inside" : ev.setting;
  const est = estimateFor(kind);
  const box = el("div", null, "progress");
  const studyLabel = ev.study ? (W.profile?.skills_offered || []).find((x) => x.id === ev.study)?.label || "study" : null;
  // The buffer pulse beside the title, larger than the activity line's: the same drawing, cloned.
  const head = el("div", null, "progress-head");
  const pulse = $("activity").querySelector(".pulse")?.cloneNode(true);
  head.append(...(pulse ? [pulse] : []), el("p", `${studyLabel ? `Running the ${studyLabel.toLowerCase()} for` : "Screening"} ${ev.site}. This usually takes about ${fmtSecs(est.secs)} (${est.basis}); you can keep looking at the map meanwhile.`, "progress-title"));
  box.append(head);
  const bar = el("div", null, "progress-bar"); bar.append(el("span"));
  bar.setAttribute("role", "progressbar"); bar.setAttribute("aria-label", "Screening progress");
  box.append(bar, el("p", "Starting…", "progress-step"));
  const host = W.pendingReply?.isConnected ? W.pendingReply : $("conversation");
  host.append(box);
  box.scrollIntoView({ block: "end", behavior: "smooth" });
  W.progress = { box, kind, est: est.secs, t0: Date.now(), base: 0, baseDone: 0, round: 0, step: "Starting", writing: false };
  W.progress.timer = setInterval(paintProgress, 1000);
  activity("");
  paintProgress();
}
// The checks are read and the model hasn't judged yet (9 Dec): what code found goes on the map and the card says so,
// so the wait for the judgement isn't a blank one. Nothing here is a flag: the words say "found", never "matters".
// The finished run replaces it (showRunOnMap drops W.interim for any other record).
export function interimWords(record) {
  const sts = (record.tobler_run.checks || []).map((c) => statementOf(c));
  const n = (state) => sts.filter((s) => s.state === state).length;
  const [found, none, not] = [n("found"), n("none"), n("not_checked")];
  const s = (k) => (k === 1 ? "" : "s");
  return `${sts.length} check${s(sts.length)} read: ${found} found something, ${none} found nothing${not ? `, ${not} not checked` : ""}. What was found is on the map`;
}
async function showInterim(ev, p) {
  try {
    const record = await ev.record();
    // The run may have landed, or another started, while the record was being put together.
    if (W.progress !== p || !p.box.isConnected) return;
    W.interim = { record, km: record.tobler_run.assessed_within_km };
    showRunOnMap(record, { staged: true });
    p.judging = true;
    p.found = interimWords(record);
    p.step = "Now judging which findings matter";
    p.box.classList.add("judging");
    paintProgress();
  } catch { /* a preview never stops a run */ }
}
export function progressEvent(ev) {
  if (ev.type === "screen_start") return startProgress(ev);
  const p = W.progress;
  if (!p) return;
  if (ev.type === "checks_done") return void showInterim(ev, p);
  if (ev.type === "baseline") { p.base = ev.layers + 1; p.step = "Checking the must-check layers and boundaries"; }
  if (ev.type === "tool" && ev.baseline) p.baseDone++;
  // The run's own steps go on the card, not on the activity line under the conversation: one indicator at a time.
  if (ev.type === "tool_start" && ev.name === "openstreetmap" && !p.round) p.step = activityFor(ev.name, ev.input);
  if (ev.type === "offer_start") p.step = activityFor("offer_start");
  if (ev.type === "tool_start" && !p.writing && p.round > 0) p.step = `Analyst, step ${p.round + 1}: ${activityFor(ev.name, ev.input)}`;
  if (ev.type === "round") {
    p.round = ev.round;
    if (!ev.tools) { p.writing = true; p.step = "Writing up the flags"; }
    else if (p.round === 1 || !p.step.startsWith("Analyst")) p.step = `Analyst, step ${p.round + 1}: searching the catalogue and fetching data`;
  }
  paintProgress();
}
function paintProgress() {
  const p = W.progress;
  if (!p?.box.isConnected) return;
  const secs = (Date.now() - p.t0) / 1000;
  // Steps: the baseline is about a fifth; the analyst usually takes 5 to 8 rounds; writing up is the last bit.
  const stepFrac = p.writing ? 0.92 : p.judging ? 0.3 : p.round ? 0.2 + 0.65 * (1 - Math.exp(-p.round / 3)) : p.base ? 0.2 * (p.baseDone / p.base) : 0.02;
  const frac = Math.min(0.96, Math.max(stepFrac, 0.9 * Math.min(1, secs / p.est) * (p.writing ? 1 : 0.9)));
  p.box.querySelector(".progress-bar span").style.width = `${Math.round(frac * 100)}%`;
  p.box.querySelector(".progress-bar").setAttribute("aria-valuenow", String(Math.round(frac * 100)));
  const over = secs > p.est * 1.3;
  // "12 of 29 layers" while the must-check layers are being read; the time so far, its unit kept on the same line.
  const count = p.base && !p.round && !p.writing && p.step.startsWith("Checking the must-check") ? `: ${Math.min(p.baseDone, p.base)} of ${p.base} done` : "";
  { let f = p.box.querySelector(".progress-found");
    if (p.found && !f) { f = el("p", "", "progress-found"); p.box.querySelector(".progress-bar").before(f); }
    if (f) f.textContent = `${p.found}.`; }
  p.box.querySelector(".progress-step").textContent = `${p.step}${count} · ${Math.round(secs)}\u00a0s so far${over ? " · taking longer than usual: busy areas need more searches" : ""}`;
}
// record: the finished run (its time is kept for the next estimate), or null when the turn failed.
export function stopProgress(record) {
  const p = W.progress;
  if (!p) return;
  clearInterval(p.timer);
  W.progress = null;
  // A run that failed leaves nothing on the map that looks like one.
  if (!record && W.interim) { W.interim = null; clearFindings(); }
  if (record) {
    const secs = Math.round((Date.now() - p.t0) / 1000);
    record.tobler_run.screen_seconds = secs;
    const all = pastTimes();
    all[p.kind] = [...(all[p.kind] || []), secs].slice(-5);
    store.set(timesKey, JSON.stringify(all));
  }
  p.box.remove();
}
