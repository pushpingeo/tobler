// Sign-in, on the preview only for now (accounts step 3, 17 Dec; tobler-web's /auth/*, web/accounts/auth.mjs).
// The settings dialog's Account box (Privacy and account tab) appears only where tobler-web says accounts are available; everywhere else (the
// release, github.io, a local check) the page asks nothing and works exactly as before. Signing in decides
// whether the page keeps places in this browser or in the account (js/ws/accountsync.js, step 5, 18 Dec).
// Session logs (js/sharelog.js) go to tobler-web's own /logs where accounts are open (logsUrl), so the server can put
// the account's id on a signed-in entry from the session cookie; the page never names the account itself.
import { isWebHost } from "../config.js";
import { $ } from "./state.js";

let box, status, me = { available: false, signed_in: false };
let asked = null;

/** Who's signed in, asked once per page load: { available, signed_in, email? }. Not a web host: never asks. */
export function accountState() {
  if (!asked) asked = isWebHost(location.hostname) ? refresh().then(() => me) : Promise.resolve(me);
  return asked;
}
/** Accounts exist on this host (tobler-web answered /auth/me), so there's somewhere to sign in. */
export const accountsHere = () => !!me.available;
/** Signed in on this page (as last asked). */
export const signedIn = () => !!(me.available && me.signed_in);
/** The signed-in account's id (step 6 records per account which browser projects it was asked about), or null. */
export const accountId = () => (signedIn() && me.id ? `user:${me.id}` : null);

/** Where session logs go: tobler-web's /logs where accounts are open here, else `fallback` (tobler-api's /logs). */
export const logsUrl = (fallback) => (me.available ? "/logs" : fallback);

const say = (text) => { status.textContent = text; };

function paint() {
  if (!box) return;
  box.hidden = !me.available;
  if (!me.available) return;
  box.querySelectorAll(".signed-out").forEach((e) => { e.hidden = me.signed_in; });
  box.querySelectorAll(".signed-in").forEach((e) => { e.hidden = !me.signed_in; });
  if (me.signed_in) box.querySelector(".who").textContent = me.email;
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
  const email = box.querySelector('input[name="accountEmail"]').value.trim();
  if (!email) { say("Type your email address first."); return; }
  say("Sending…");
  try {
    const r = await fetch("/auth/link", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
    const j = await r.json().catch(() => ({}));
    say(r.ok ? `A sign-in link is on its way to ${j.sent_to}. It works once, for ${j.minutes} minutes.` : (j.error || `That didn't work. Try again (error ${r.status}).`));
  } catch { say("Couldn't reach Tobler. Try again in a moment."); }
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
  box.querySelector('[data-op="account-link"]').addEventListener("click", askLink);
  box.querySelector('input[name="accountEmail"]').addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); askLink(); } });
  box.querySelector('[data-op="account-signout"]').addEventListener("click", signOut);
  accountState();
}
