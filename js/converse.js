// The conversation agent: one turn at a time, working from a compact project summary rather than the whole
// history, so long sessions don't rot. Old tool results are never replayed; the agent asks tools for detail.
// No DOM here, so the page and the evaluation share it.
import { toolResultText, clean } from "./fence.js";
import { isSkillMarker } from "./skillref.js";

export function parseSkill(text) {
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  const meta = {};
  if (fm) for (const line of fm[1].split("\n")) { const m = line.match(/^(\w+):\s*(.*)$/); if (m) meta[m[1]] = m[2].trim(); }
  return { name: meta.name, version: meta.version, description: meta.description, body: fm ? text.slice(fm[0].length) : text };
}

// The conversation's prompt, by name (B3, 5 Dec 2026): the text is in the private repo pushpingeo/tobler-skills and is
// built by tobler-api (or, for the gate and try-requests, the same code in Node). skills: the skills the conversation
// may load ({ name, version }); loaded: those already loaded, which the prompt carries whole; industry: the profile's
// id, whose line the prompt adds; comingSoon false leaves out what isn't built yet.
export function conversationPrompt({ skills, loaded = [], industry = null, comingSoon = true }) {
  return { kind: "conversation", skills: skills.map((s) => ({ name: s.name, version: s.version })), loaded: loaded.map((s) => s.name), industry, coming_soon: comingSoon };
}

// Earlier assistant messages in this turn lose their thinking blocks (signed to the system prompt).
function compact(history) {
  return history.map((m, i) => {
    if (m.role !== "assistant" || i === history.length - 1 || typeof m.content === "string") return m;
    const content = m.content.filter((b) => b.type !== "thinking" && b.type !== "redacted_thinking");
    return { role: "assistant", content: content.length ? content : [{ type: "text", text: "…" }] };
  });
}

// recent: [{ role: "user" | "assistant", text }] — the last few exchanges as plain text, oldest first.
export function buildMessages({ recent = [], summary, userText }) {
  const msgs = [];
  for (const m of recent) {
    if (!m.text) continue;
    if (msgs.length && msgs.at(-1).role === m.role) msgs.at(-1).content += "\n\n" + m.text;
    else msgs.push({ role: m.role, content: m.text });
  }
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  const now = `<project>\n${summary}\n</project>\n\n${userText}`;
  if (msgs.length && msgs.at(-1).role === "user") msgs.at(-1).content += "\n\n" + now;
  else msgs.push({ role: "user", content: now });
  return msgs;
}

// One turn. Throws on failure so the caller can roll back and leave no half exchange behind.
// Tools that only look things up, so several can run at once.
// A skill is Tobler's own written method, not outside data, so it goes to the model whole. Through the fence it was
// cut to 200 characters, and the analyst worked from a skill's first lines on the turn it loaded it (found 20 Nov).
export function resultFor(name, out) {
  // A private skill's marker goes as it is: tobler-api swaps the skill's text in (B3).
  if (name === "load_skill" && isSkillMarker(out?.method)) return out.method;
  if (name === "load_skill" && typeof out?.method === "string") return `Skill ${out.skill}. Follow this method:\n\n${out.method.replace(/^---[\s\S]*?---\n/, "")}`;
  // The guide whole (3 Dec): tool results clip long strings, and the analyst must answer from these words, not memory.
  if (name === "show_guide" && typeof out?.guide === "string") return `${out.card_shown ? "The guide card is on screen." : "The guide card couldn't be shown here."} Answer the person's question from this text only, in a line or two:\n\n${out.guide}`;
  return toolResultText(out);
}

export const READ_ONLY = new Set(["load_skill", "find_place", "find_features_near", "get_place", "work_on_site", "find_data", "get_data", "get_elevation", "get_run"]);

// The line under a turn that failed (Tidy, 16 Dec). "Nothing was changed" is said only when it's true: no tool that can
// change the project (anything outside READ_ONLY) was started, whether it finished, failed or was the direct run.
// Otherwise the person is told some of it may have happened, and where to look. `trace`: the steps are shown.
export function failedTurnLine(message, { events = [], direct = null, trace = false } = {}) {
  const why = String(message || "something went wrong").replace(/\.$/, "");
  const changing = (direct && !READ_ONLY.has(direct.name)) || events.some((e) => e.tool && !READ_ONLY.has(e.tool));
  if (!changing) return `That didn't work: ${why}. Nothing was changed by this request; try again.`;
  return `That didn't work: ${why}. Some of it may have been done before it stopped${trace ? " (see How I worked this out)" : ""}, so check your places and the map before trying again.`;
}

// finish(name, input, output): for tools that end the turn (a run, a hold), the reply written in code; null to carry
// on. When any tool in a step returns one, the turn ends there and that text is the reply: the model isn't asked to
// write it. { text, soft: true } (buttons shown) also ends the turn, but keeps the model's own line from that step. This is how a rule that must always hold stays out of the tool results (plan item 1, 25 Nov).
export async function runTurn({ prompt, messages, tools, exec, callClaude, onEvent = () => {}, maxRounds = 10, finish = () => null }) {
  const history = messages.map((m) => ({ ...m }));
  const usage = { input_tokens: 0, output_tokens: 0 };
  let text = "", stopReason = null, shown = null;
  for (let round = 0; round < maxRounds; round++) {
    const t0 = Date.now();
    const resp = await callClaude({ prompt, messages: compact(history), tools });
    onEvent({ type: "round", round, ms: Date.now() - t0, input_tokens: resp.usage?.input_tokens || 0, output_tokens: resp.usage?.output_tokens || 0, tools: resp.content.filter((b) => b.type === "tool_use").length });
    usage.input_tokens += resp.usage?.input_tokens || 0;
    usage.output_tokens += resp.usage?.output_tokens || 0;
    history.push({ role: "assistant", content: resp.content });
    stopReason = resp.stop_reason;
    const said = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    if (said) { text = said; onEvent({ type: "text", text: said, final: resp.stop_reason !== "tool_use" }); }
    if (resp.stop_reason === "max_tokens") { onEvent({ type: "warning", message: "The reply hit the length limit." }); break; }
    const uses = resp.content.filter((b) => b.type === "tool_use");
    if (resp.stop_reason !== "tool_use" || !uses.length) break;
    // Searches and lookups in one step run at once; tools that change the map run in order, after them.
    const endings = new Map();
    const run1 = async (u) => {
      onEvent({ type: "tool_start", name: u.name, input: u.input });
      const t1 = Date.now();
      try {
        const out = await exec(u.name, u.input || {});
        onEvent({ type: "tool", name: u.name, input: u.input, output: out, ms: Date.now() - t1 });
        const end = finish(u.name, u.input || {}, out);
        if (end) endings.set(u.id, end);
        return { type: "tool_result", tool_use_id: u.id, content: resultFor(u.name, out) };
      } catch (e) {
        onEvent({ type: "tool", name: u.name, input: u.input, error: e.message, ms: Date.now() - t1 });
        return { type: "tool_result", tool_use_id: u.id, is_error: true, content: clean(String(e.message)) };
      }
    };
    const byId = new Map();
    const parallel = uses.filter((u) => READ_ONLY.has(u.name));
    (await Promise.all(parallel.map(run1))).forEach((r, i) => byId.set(parallel[i].id, r));
    for (const u of uses) if (!READ_ONLY.has(u.name)) byId.set(u.id, await run1(u));
    const results = uses.map((u) => byId.get(u.id));
    history.push({ role: "user", content: results });
    const ended = uses.map((u) => endings.get(u.id)).filter(Boolean);
    if (ended.length) {
      // A run's reply (a string) always wins. Buttons ({ text, soft: true }) end the turn too, but the model's own line
      // from this step is kept when it wrote one; code's line is only the fallback.
      const hard = ended.filter((e) => typeof e === "string");
      // { text, shown } (2 Dec): a run or a plan whose card is the answer. text is the full reply (the log, the
      // analyst's memory); shown is what the page prints under the card, often nothing.
      const full = ended.filter((e) => typeof e === "string" || e.shown != null);
      text = full.length ? full.map((e) => (typeof e === "string" ? e : e.text)).join("\n\n") : said || ended.map((e) => e.text).filter(Boolean).join("\n\n");
      if (full.length && full.every((e) => typeof e !== "string")) shown = full.map((e) => e.shown).filter(Boolean).join("\n\n");
      stopReason = "finished_in_code";
      onEvent({ type: "text", text, final: true, by: "code" });
      break;
    }
    if (round === maxRounds - 1) onEvent({ type: "warning", message: "Stopped after the maximum number of steps." });
  }
  return { text, ...(shown != null ? { shown } : {}), usage, history, stopReason };
}

// What the activity line says while a tool runs.
export function activityFor(name, input = {}) {
  switch (name) {
    case "load_skill": return `Loading the ${input.name} skill`;
    case "find_place": return `Searching for “${input.query}”`;
    // Ids (D2, C3) are for tool calls only, never shown to the person.
    case "find_features_near": return `Looking for ${input.feature_type} within ${input.radius_km} km${/^C\d+$/i.test(String(input.anchor || "")) ? "" : ` of ${input.anchor}`}`;
    case "make_place": return "Building the area";
    case "edit_place": return `Changing ${input.place}`;
    case "offer_choices": return "Laying out the options";
    case "ask_asset_type": return "Asking what's planned there";
    case "offer_skills": return "Offering the skills";
    case "get_place": return `Reading ${input.place}`;
    case "find_data": return `Searching the catalogue for “${input.text}”`;
    case "get_data": return `Fetching ${input.theme ? `${input.theme} ` : ""}data for ${input.place}`;
    case "get_elevation": return `Reading the elevation over ${input.place}`;
    case "work_on_site": return `Going to ${input.place}`;
    case "remove_place": return `Removing ${input.place}`;
    case "use_file_features": return "Making the site from your file";
    case "set_file_transformation": return "Converting your file's coordinates";
    case "screen_site": return `Screening ${input.place} for environmental constraints and E&S risk (this takes a minute)`;
    case "get_run": return `Reading the screen ${input.run || ""}`.trim();
    case "bring_in_layers": return (input.layers || []).length ? "Bringing in the layers" : "Leaving the layers out";
    case "offer_start": return "Looking in the atlas for what wasn't checked";
    case "openstreetmap": return !input.overpass ? "Reading OpenStreetMap"
      : input.patient ? "Asking OpenStreetMap's public servers (when they're busy this can take up to a minute)" : "Asking OpenStreetMap's public servers";
    case "show_area": return "Moving the map there";
    case "show_guide": return "Opening the guide";
    case "measure": return input.to ? "Measuring the distance" : "Measuring";
    case "show_on_map": return input.clear ? "Clearing the map" : "Showing the findings on the map";
    default: return `Running ${name}`;
  }
}
