// Which account this page is for, said on every request it makes about an account (F158, 25 Dec). The session is a
// cookie every tab shares: another tab can sign out and in as someone else while this page still holds the first
// person's sites. So the page names the account it loaded with, and tobler-web refuses when the session is another's
// (web/accounts/auth.mjs accountRequest). The name only ever refuses; the session alone grants. No DOM.
//
// Set once per page load and never changed: a page that followed the cookie would agree with whoever signed in last.

export const ACCOUNT_HEADER = "x-tobler-account";
export const NOBODY = "none"; // loaded signed out

let account; // undefined until /auth/me has answered; then the account's id, or null when signed out
/** The account this page loaded with (an id, or null signed out). The first answer stands; later ones are ignored. */
export function setPageAccount(id) { if (account === undefined) account = id || null; }
/** The account this page loaded with: an id, null (signed out) or undefined (not asked yet, or no accounts here). */
export const pageAccount = () => account;
/** The header to send, or none before the page knows. */
export const accountHeaders = () => (account === undefined ? {} : { [ACCOUNT_HEADER]: account || NOBODY });

/** This browser isn't signed in as this page's account any more. reason: "other-account" or "signed-out". */
export class NotThisAccount extends Error {
  constructor(reason) {
    super(reason === "other-account" ? "this browser is now signed in to a different account" : "you're no longer signed in");
    this.name = "NotThisAccount";
    this.reason = reason;
  }
}

/**
 * fetch for the account's own routes. Throws NotThisAccount instead of answering when the session isn't this page's, so
 * no caller can take the refusal for "changed somewhere else", "no such site" or "deleted", or carry on with the next step.
 */
export async function accountFetch(path, opts = {}, fetchFn = fetch) {
  const r = await fetchFn(path, { credentials: "same-origin", cache: "no-store", ...opts, headers: { ...(opts.headers || {}), ...accountHeaders() } });
  if (r.status === 412) throw new NotThisAccount("other-account");
  if (r.status === 401 && account) throw new NotThisAccount("signed-out");
  return r;
}
