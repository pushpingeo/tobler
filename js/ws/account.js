// Sign-in, on the preview only for now (accounts step 3, 17 Dec; tobler-web's /auth/*, web/accounts/auth.mjs).
// The header's Sign in button with its box (#signin, 2 Jan), and the settings dialog's Account box (who's signed in,
// sign out, move work in, delete), appear only where tobler-web says accounts are available; everywhere else (the
// release, github.io, a local check) the page asks nothing and works exactly as before. Signing in decides
// whether the page keeps places in this browser or in the account (js/ws/accountsync.js, step 5, 18 Dec).
// Session logs (js/sharelog.js) go to tobler-web's own /logs where accounts are open (logsUrl), so the server can put
// the account's id on a signed-in entry from the session cookie. The page names the account it loaded with on each
// request, only so tobler-web can refuse when another tab has signed in as someone else (F158, js/accountfetch.js).
import { isWebHost } from "../config.js";
import { setPageAccount, pageAccount } from "../accountfetch.js";
import { $ } from "./state.js";
import { flushSave } from "./projects.js";
import { openSettings } from "./sheet.js";

let box, status, dlg, dlgStatus, whoBtn, sentTo = null, sentAt = 0, me = { available: false, signed_in: false };
let asked = null, known = false;
let pageEmail = null; // the address of the account this page loaded with; `me` can change under it, this doesn't

/** Who's signed in, asked once per page load: { available, signed_in, email? }. Not a web host: never asks. */
export function accountState() {
  if (!asked) asked = isWebHost(location.hostname) ? refresh().then(() => {
    if (me.available) { setPageAccount(me.signed_in ? me.id : null); pageEmail = me.signed_in ? me.email : null; }
    return me;
  }) : Promise.resolve(me);
  asked.then(() => { known = true; });
  return asked;
}
/** Whether the page knows yet if anyone's signed in: nothing is kept anywhere before it does (js/ws/keptwork.js). */
export const accountKnown = () => known;
/** Accounts exist on this host (tobler-web answered /auth/me), so there's somewhere to sign in. */
export const accountsHere = () => !!me.available;
/** Signed in on this page (as last asked). */
export const signedIn = () => !!(me.available && me.signed_in);
/** The signed-in account's id (step 6 records per account which browser projects it was asked about), or null. */
export const accountId = () => (signedIn() && pageAccount() ? `user:${pageAccount()}` : null);
/** The email of the account this page loaded with (null signed out): whom to sign in as again (js/ws/accountsync.js). */
export const accountEmail = () => pageEmail;

/** Where session logs go: tobler-web's /logs where accounts are open here, else `fallback` (tobler-api's /logs). */
export const logsUrl = (fallback) => (me.available ? "/logs" : fallback);

const say = (text) => { status.textContent = text; };
const sayIn = (text) => { dlgStatus.textContent = text; }; // in the sign-in box

/** Open the sign-in box (signing in and making an account are one form), at the email, or at the code once it's sent.
 *  Where accounts aren't open, or someone's signed in already, it does nothing. */
export async function openSignIn(focusOn = "#account-email") {
  await accountState();
  if (!me.available || me.signed_in || !dlg) return;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector(focusOn)?.focus();
}

function paint() {
  if (!box) return;
  box.hidden = !me.available;
  whoBtn.hidden = !me.available;
  if (!me.available) return;
  box.querySelectorAll(".signed-out").forEach((e) => { e.hidden = me.signed_in; });
  box.querySelectorAll(".signed-in").forEach((e) => { e.hidden = !me.signed_in; });
  if (me.signed_in) box.querySelector(".who").textContent = me.email;
  // The header's button: "Sign in", or the signed-in person's initial, which opens their account in Settings.
  whoBtn.classList.toggle("in", me.signed_in);
  whoBtn.querySelector(".who-words").textContent = me.signed_in ? (me.email || "?").slice(0, 1).toUpperCase() : "Sign in";
  whoBtn.title = me.signed_in ? `Signed in as ${me.email}` : "Sign in or create an account";
  if (me.signed_in) whoBtn.setAttribute("aria-label", `Your account: ${me.email}`); else whoBtn.removeAttribute("aria-label");
}

async function refresh() {
  if (!box) box = $("account");
  try {
    const r = await fetch("/auth/me", { credentials: "same-origin", cache: "no-store" });
    me = r.ok ? await r.json() : { available: false, signed_in: false };
  } catch { me = { available: false, signed_in: false }; }
  paint();
}

async function askLink() {
  const email = dlg.querySelector('input[name="accountEmail"]').value.trim();
  if (!email) { sayIn("Type your email address first."); return; }
  sayIn("Sending…");
  try {
    const r = await fetch("/auth/link", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { sayIn(j.error || `That didn't work. Try again (error ${r.status}).`); return; }
    // The code signs in this tab, wherever the mail app opens the link (Rob, 20 Dec: from a private window the link
    // opened in a normal one, so the sites drawn here never moved in).
    sentTo = j.sent_to; sentAt = Date.now();
    sayIn(`An email is on its way to ${j.sent_to}. Type its 6-digit code here to sign in this window, or open its link in this browser. Either works once, for ${j.minutes} minutes.`);
    const row = dlg.querySelector(".code-row");
    row.hidden = false;
    row.querySelector("input").value = "";
    row.querySelector("input").focus();
  } catch { sayIn("Couldn't reach Tobler. Try again in a moment."); }
}

async function useCode() {
  const code = dlg.querySelector('input[name="accountCode"]').value.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) { sayIn("Type the 6-digit code from the email."); return; }
  const email = sentTo || dlg.querySelector('input[name="accountEmail"]').value.trim();
  sayIn("Signing in…");
  try {
    const r = await fetch("/auth/code", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, code }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { sayIn(j.error || `That didn't work. Try again (error ${r.status}).`); return; }
    // What's on the page is saved in this browser first, so the reload offers it into the account.
    sayIn("Signed in. Reloading…");
    try { await flushSave(); } catch { /* it was saved as it went */ }
    location.reload();
  } catch { sayIn("Couldn't reach Tobler. Try again in a moment."); }
}

// Back in this tab after asking for an email (Rob, 20 Dec: the link opened a new window, and back here nothing asked
// for the code, which sat in Settings). If the link signed this browser in meanwhile, reload, so what's here is offered
// into the account; otherwise open the sign-in box at the code. Only while an email is waiting (its 15 minutes).
let checking = false;
async function backFromEmail() {
  if (checking || !sentTo || Date.now() - sentAt > 15 * 60e3 || document.visibilityState !== "visible") return;
  checking = true;
  const was = me.signed_in;
  // Saved into this browser first, while the page still counts as signed out: once it knows it's signed in, a save
  // would go to the account, and what's here must only move in with the person's yes (invariant 7).
  try { if (!was) await flushSave(); } catch { /* saved as it went */ }
  try { await refresh(); } finally { checking = false; }
  if (me.signed_in && !was) { sentTo = null; location.reload(); return; }
  if (me.signed_in) return;
  const row = dlg.querySelector(".code-row");
  row.hidden = false;
  if (!row.querySelector("input").value) {
    await openSignIn("#account-code");
    sayIn(`Type the 6-digit code from the email to ${sentTo} to sign in this window.`);
  }
}

async function signOut() {
  try { await fetch("/auth/signout", { method: "POST", credentials: "same-origin" }); } catch { /* refreshed below */ }
  say("Signed out. Reloading…");
  await refresh();
  // The account's places were on this page; signed out, they mustn't stay on it or be saved into the browser.
  setTimeout(() => location.reload(), 600);
}

export function initAccount() {
  box = $("account");
  if (!box) return;
  status = $("account-status");
  dlg = $("signin"); dlgStatus = $("signin-status"); whoBtn = $("who-btn");
  whoBtn.addEventListener("click", () => (signedIn() ? openSettings("privacy", '[data-op="account-signout"]') : openSignIn()));
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  box.querySelector('[data-op="account-open"]').addEventListener("click", () => { $("settings").close(); openSignIn(); });
  dlg.querySelector('[data-op="account-link"]').addEventListener("click", askLink);
  dlg.querySelector('input[name="accountEmail"]').addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); askLink(); } });
  box.querySelector('[data-op="account-signout"]').addEventListener("click", signOut);
  dlg.querySelector('[data-op="account-code"]').addEventListener("click", useCode);
  window.addEventListener("focus", backFromEmail);
  document.addEventListener("visibilitychange", backFromEmail);
  dlg.querySelector('input[name="accountCode"]').addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); useCode(); } });
  accountState();
}
