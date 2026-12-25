// Deleting the account from Settings → Account (accounts step 7, 18 Dec; the server: web/accounts/deleteaccount.mjs
// through tobler-web's /account/*). Rob's yes to the plan, 11:02: immediate, confirmed by typing the account's email.
//
// What the browser does afterwards (nothing is sent; it's all this device's own store):
// - This account's marks come off the browser's projects: its "asked about" answer, and "moved" on any copy the account
//   never confirmed holding (the confirmed ones were already deleted on a signed-in load, js/browsermove.js
//   cleanMoved). Those become ordinary browser projects again.
// - What the signed-in page kept in this browser (LOCAL: secured sites without a yes, screens that read secured layers)
//   either goes, if the box is ticked (unticked by default), or becomes an ordinary browser project, "Kept from your
//   deleted account", which opens signed out like any other.
// - The page reloads signed out, with one line saying the account was deleted.
import { accountHeaders } from "../accountfetch.js";
import { $ } from "./state.js";
import { accountId, accountState } from "./account.js";
import { haltSync } from "./accountsync.js";
import { allProjects, saveProject, deleteProject, loadProject, newProjectId } from "../projectstore.js";
import { LOCAL } from "../browsermove.js";
import { note } from "./chat.js";
import { openSettings } from "./sheet.js";

const DONE_FLAG = "tobler-account-deleted";
let dlg, wired = false, me = null;

const plural = (n, w, many = `${w}s`) => `${n} ${n === 1 ? w : many}`;
const say = (t) => { $("account-delete-status").textContent = t; };

/** The browser's side, once the server has deleted the account. Exported for the tests. */
export async function forgetAccountInBrowser(account, { clearLocal = false } = {}) {
  const projects = await allProjects();
  for (const pr of projects) {
    if (pr.id === LOCAL) continue;
    let changed = false;
    const next = { ...pr };
    if (next.offered?.[account]) { next.offered = { ...next.offered }; delete next.offered[account]; changed = true; }
    if ((next.moved || next.partly_moved)?.account === account) {
      next.places = (next.places || []).map(({ moved_at, moved_to, ...p }) => p);
      delete next.moved; delete next.partly_moved;
      changed = true;
    }
    if (changed) await saveProject(next);
  }
  const local = await loadProject(LOCAL).catch(() => null);
  if (local) {
    if (!clearLocal && (local.places?.length || local.runs?.length)) {
      const t = new Date().toISOString();
      await saveProject({ ...local, id: newProjectId(), name: "Saved from your deleted account", created_at: local.created_at || t, updated_at: t });
    }
    await deleteProject(LOCAL);
  }
}

async function open() {
  me = { account: accountId(), email: document.querySelector("#account .who")?.textContent || "" };
  if (!me.account) return;
  document.getElementById("settings")?.close?.();
  const input = dlg.querySelector('input[name="confirmEmail"]');
  input.value = "";
  dlg.querySelector('[data-op="account-delete-go"]').disabled = true;
  say("");
  dlg.showModal();
  // Counts, for the list. A failure leaves the plain words.
  try {
    const r = await fetch("/account/summary", { credentials: "same-origin", cache: "no-store", headers: accountHeaders() });
    if (r.ok) {
      const s = await r.json();
      if (Number.isFinite(s.places)) dlg.querySelector(".del-counts").textContent = `Your ${plural(s.places, "site")} and their analyses, saved in your account.`;
      dlg.querySelector(".del-links").textContent = s.links
        ? `The ${plural(s.links, "share link")} you made while signed in.`
        : "The share links you made while signed in (none so far).";
      dlg.querySelector(".del-list li:nth-child(2)").textContent = s.keys
        ? `Your ${plural(s.keys, "key")} for Claude and ChatGPT: ${s.keys === 1 ? "it stops" : "they stop"} working at once.`
        : "Any keys for Claude and ChatGPT on your account: they stop working at once.";
    }
  } catch { /* the plain words stay */ }
  const local = await loadProject(LOCAL).catch(() => null);
  const n = local?.places?.length || 0, m = local?.runs?.length || 0;
  const line = dlg.querySelector(".local-line");
  line.hidden = !(n || m);
  line.querySelector("input").checked = false;
  line.querySelector(".local-count").textContent = ` ${n ? plural(n, "site") : ""}${n && m ? " and " : ""}${m ? plural(m, "analysis", "analyses") : ""} saved only in this browser while you were signed in (from secured services). Unticked, ${n + m === 1 ? "it stays" : "they stay"} here as an ordinary project you can open signed out.`;
  input.focus();
}

async function go() {
  const btn = dlg.querySelector('[data-op="account-delete-go"]');
  const email = dlg.querySelector('input[name="confirmEmail"]').value.trim();
  btn.disabled = true;
  say("Deleting…");
  let out = null, status = 0;
  try {
    const r = await fetch("/account/delete", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", ...accountHeaders() }, body: JSON.stringify({ email }) });
    status = r.status;
    out = await r.json().catch(() => null);
  } catch { /* below */ }
  if (status !== 200 || !out?.deleted) {
    say(out?.error || "Couldn't reach Tobler, so nothing was deleted. Try again.");
    btn.disabled = false;
    return;
  }
  haltSync(); // nothing more goes to the account from this page
  try { await forgetAccountInBrowser(me.account, { clearLocal: dlg.querySelector('input[name="clearLocal"]').checked }); } catch { /* no browser store */ }
  try { sessionStorage.setItem(DONE_FLAG, out.logs === "done" ? "done" : "logs"); } catch { /* none */ }
  say("Deleted. Reloading…");
  setTimeout(() => location.reload(), 400);
}

export function initAccountDelete() {
  dlg = $("account-delete");
  // After the reload: one line, signed out.
  let done = null;
  try { done = sessionStorage.getItem(DONE_FLAG); sessionStorage.removeItem(DONE_FLAG); } catch { /* none */ }
  // After the page has asked who's signed in, so the line lands below anything the page puts up first.
  if (done) accountState().then(() => note(`Your account was deleted. ${done === "logs" ? "Its session logs follow within a few days. " : ""}You're signed out, and Tobler saves sites in this browser again.`));
  if (!dlg || wired) return;
  wired = true;
  document.querySelector('#account [data-op="account-delete"]')?.addEventListener("click", open);
  const input = dlg.querySelector('input[name="confirmEmail"]');
  const btn = dlg.querySelector('[data-op="account-delete-go"]');
  input.addEventListener("input", () => { btn.disabled = input.value.trim().toLowerCase() !== me?.email.toLowerCase(); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (!btn.disabled) go(); } });
  btn.addEventListener("click", go);
  // Keeping the account goes back to where it was asked: Settings, Privacy and account, at Delete account.
  dlg.addEventListener("close", () => {
    if (/Deleted/.test($("account-delete-status")?.textContent || "")) return;
    openSettings("privacy", '[data-op="account-delete"]');
  });
}
