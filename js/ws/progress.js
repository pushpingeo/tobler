// The progress card while a screen runs: how long it usually takes and where it has got to.
import { activityFor } from "../converse.js";
import { W, $, store } from "./state.js";
import { el, activity, showCard } from "./chat.js";
import { showRunOnMap, clearFindings } from "./map.js";
import { showRun } from "./runcard.js";
import { setSheet } from "./sheet.js";
import { statementOf } from "../statement.js";
import { evidenceWithin } from "../run/reassess.js";
import { lineKeys } from "../lines.js";
import * as U from "../units.js";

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
  // A screen's card lists its three steps; a study or a developable area keeps the one line.
  if (!ev.study) {
    const list = el("ol", null, "progress-list");
    for (const [id, text] of [["read", "Reading the checks"], ["draw", "Putting what was found on the map"], ["judge", "Reviewing what was found"], ["gaps", "Looking in the catalogue for what wasn't checked"]]) {
      const li = el("li", null, id === "read" ? "on" : ""); li.dataset.step = id;
      li.append(el("i"), el("span", text));
      list.append(li);
    }
    box.append(list);
  }
  box.append(bar, el("p", "Starting…", "progress-step"));
  const host = W.pendingReply?.isConnected ? W.pendingReply : $("conversation");
  host.append(box);
  // On a phone the plan card had the sheet tall; while the screen runs it drops to half, so what's found can be seen
  // arriving on the map (13 Dec, the panel review: the map was a 200 px strip). The run card keeps it at half (14 Dec).
  if (innerWidth <= 720) setSheet(true);
  showCard(box);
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
  return `${sts.length} check${s(sts.length)} read: ${found} found something, ${none} found nothing${not ? `, ${not} not checked` : ""}`;
}
// How many findings the run card will count within the run's reach: the same lines it counts (ws/runcard.js paintReach).
function findingCount(record) {
  const rows = evidenceWithin(record, record.tobler_run.assessed_within_km).filter((f) => !f.properties.surrounds).map((f) => f.properties);
  const keys = lineKeys(rows);
  return new Set(rows.map((r) => keys.get(r))).size;
}
// The card's steps for a screen (9 Dec, Rob: more confidence that something is happening). Each is a real stage
// with a real figure: reading the checks, putting what was found on the map (ring by ring), analysing (the model's judgement: "analysing" is Rob's word for the card, 9 Dec). A step is waiting,
// on (the one in hand) or done.
function setStep(p, id, state, text) {
  const li = p.box.querySelector(`.progress-list [data-step="${id}"]`);
  if (!li) return;
  li.className = state;
  if (text != null) li.querySelector("span").textContent = text;
}
async function showInterim(ev, p) {
  try {
    const record = await ev.record();
    // The run may have landed, or another started, while the record was being put together.
    if (W.progress !== p || !p.box.isConnected) return;
    W.interim = { record, km: record.tobler_run.assessed_within_km };
    // The early run card (9 Dec): the checks readable now, the flags filling in when the analyst is done. A study and
    // the developable area keep the one card at the end (no interim record reaches them).
    let early = false;
    try { showRun(record, { interim: true }); early = true; } catch (e) { console.warn("early run card", e); }
    p.judging = true;
    p.step = "";
    // On a phone the early card sits above this one, out of view: say where the checks are.
    setStep(p, "read", "done", `${interimWords(record)}.${early ? " Each check is in the card above." : ""}`);
    setStep(p, "draw", "on");
    const n = findingCount(record);
    showRunOnMap(record, { keepFocus: true, staged: (st) => {
      if (W.progress !== p) return;
      if (st.done) { setStep(p, "draw", "done", n ? `${n} finding${n === 1 ? "" : "s"} on the map.` : "Nothing found to put on the map."); setStep(p, "judge", "on"); }
      else setStep(p, "draw", "on", `Putting what was found on the map: within ${U.setDist(st.km)}`);
    } });
    p.box.classList.add("judging");
    paintProgress();
    // The card has grown: keep its last line in view (it sat under the composer, Rob's screenshot of 9 Dec).
    showCard(p.box);
  } catch { /* a preview never stops a run */ }
}
export function progressEvent(ev) {
  if (ev.type === "screen_start") return startProgress(ev);
  const p = W.progress;
  if (!p) return;
  if (ev.type === "checks_done") return void showInterim(ev, p);
  if (ev.type === "baseline") { p.base = ev.layers + 1; p.step = "Checking the required layers and boundaries"; }
  if (ev.type === "tool" && ev.baseline) p.baseDone++;
  // The run's own steps go on the card, not on the activity line under the conversation: one indicator at a time.
  if (ev.type === "tool_start" && ev.name === "openstreetmap" && !p.round) p.step = activityFor(ev.name, ev.input);
  if (ev.type === "offer_start") { p.step = p.judging ? "" : activityFor("offer_start"); if (p.judging) { setStep(p, "judge", "done"); setStep(p, "gaps", "on"); } }
  if (ev.type === "tool_start" && !p.writing && p.round > 0) p.step = `Analyst, step ${p.round + 1}: ${activityFor(ev.name, ev.input)}`;
  if (ev.type === "round") {
    p.round = ev.round;
    if (!ev.tools) { p.writing = true; p.step = p.judging ? "" : "Writing up the flags"; if (p.judging) setStep(p, "judge", "done"); }
    else if (p.round === 1 || !p.step.startsWith("Reviewing, step")) p.step = `Reviewing, step ${p.round + 1}: searching the catalogue and fetching data`;
  }
  paintProgress();
}
function paintProgress() {
  const p = W.progress;
  if (!p?.box.isConnected) return;
  const secs = (Date.now() - p.t0) / 1000, tall = p.box.offsetHeight;
  // Steps: the baseline is about a fifth; the analyst usually takes 5 to 8 rounds; writing up is the last bit.
  const stepFrac = p.writing ? 0.92 : p.judging ? 0.3 : p.round ? 0.2 + 0.65 * (1 - Math.exp(-p.round / 3)) : p.base ? 0.2 * (p.baseDone / p.base) : 0.02;
  const frac = Math.min(0.96, Math.max(stepFrac, 0.9 * Math.min(1, secs / p.est) * (p.writing ? 1 : 0.9)));
  p.box.querySelector(".progress-bar span").style.width = `${Math.round(frac * 100)}%`;
  p.box.querySelector(".progress-bar").setAttribute("aria-valuenow", String(Math.round(frac * 100)));
  const over = secs > p.est * 1.3;
  // "12 of 29 layers" while the must-check layers are being read; the time so far, its unit kept on the same line.
  const count = p.base && !p.round && !p.writing && p.step.startsWith("Checking the required") ? `: ${Math.min(p.baseDone, p.base)} of ${p.base} done` : "";
  p.box.querySelector(".progress-step").textContent = `${p.step}${count}${p.step ? " · " : ""}${Math.round(secs)}\u00a0s so far${over ? " · taking longer than usual: busy areas need more searches" : ""}`;
  // A longer line can wrap and put the card's foot behind the line below: kept in view if it was (U28), never pulled back
  // to someone who has scrolled away.
  const grew = p.box.offsetHeight - tall, past = p.box.getBoundingClientRect().bottom - $("conversation").getBoundingClientRect().bottom;
  if (grew > 0 && past > 0 && past <= grew) showCard(p.box, { again: false });
}
// record: the finished run (its time is kept for the next estimate), or null when the turn failed.
export function stopProgress(record) {
  const p = W.progress;
  if (!p) return;
  clearInterval(p.timer);
  W.progress = null;
  // A run that failed leaves nothing on the map, or in the conversation, that looks like one.
  if (!record && W.interim) { W.interim = null; clearFindings(); }
  if (!record) document.querySelectorAll(".run.interim").forEach((c) => c.remove());
  if (record) {
    const secs = Math.round((Date.now() - p.t0) / 1000);
    record.tobler_run.screen_seconds = secs;
    const all = pastTimes();
    all[p.kind] = [...(all[p.kind] || []), secs].slice(-5);
    store.set(timesKey, JSON.stringify(all));
  }
  p.box.remove();
}
