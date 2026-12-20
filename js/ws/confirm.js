// One confirm for every delete (Rob's card, 20 Dec ~15:20): the same dialog as Delete account (.dlg .confirm in
// css/workspace.css), instead of the browser's own grey box. A site, an empty project, the card's and the map's bin, and
// a project holding sites (its name typed to confirm) all ask here.
//
// askConfirm({ title, words, note, ok, cancel, typed }) → Promise<boolean>. typed: a name the person types before the
// danger button turns on (compared with match(value, typed)). Esc, Cancel and × answer false. Focus goes to the field
// (typed) or Cancel, and back to whatever had it when the dialog closes.
let dlg = null;

function build() {
  dlg = document.createElement("dialog");
  dlg.id = "ask-confirm";
  dlg.className = "dlg confirm ask-confirm";
  dlg.setAttribute("aria-labelledby", "ask-confirm-title");
  dlg.innerHTML = `<form method="dialog">
    <header class="dlg-head"><h2 id="ask-confirm-title"></h2><button class="dlg-close close" value="cancel" title="Close" aria-label="Close">×</button></header>
    <p class="ask-words"></p>
    <p class="hint-line ask-note"></p>
    <label class="confirm-label ask-typed-label" for="ask-confirm-typed" hidden></label>
    <input id="ask-confirm-typed" class="ask-typed" type="text" autocomplete="off" spellcheck="false" hidden>
    <div class="del-buttons"><button value="cancel" class="chip" data-op="ask-cancel"></button><button value="ok" class="chip danger" data-op="ask-go"></button></div>
  </form>`;
  document.body.append(dlg);
}

export function askConfirm({ title, words, note = "", ok = "Delete", cancel = "Cancel", typed = null, match = (a, b) => a.trim() === b }) {
  if (!dlg) build();
  const back = document.activeElement;
  const q = (s) => dlg.querySelector(s);
  q("#ask-confirm-title").textContent = title;
  q(".ask-words").textContent = words;
  q(".ask-note").textContent = note;
  q("[data-op='ask-go']").textContent = ok;
  q("[data-op='ask-cancel']").textContent = cancel;
  const input = q(".ask-typed"), label = q(".ask-typed-label"), go = q("[data-op='ask-go']");
  input.hidden = label.hidden = !typed;
  input.value = "";
  input.placeholder = typed || "";
  label.textContent = typed ? `Type ${typed} to confirm` : "";
  go.disabled = !!typed;
  input.oninput = () => { go.disabled = !match(input.value, typed); };
  // Enter in the field confirms only when the name matches (the form's first button is ×, which would cancel).
  input.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); if (!go.disabled) dlg.close("ok"); } };
  dlg.returnValue = "";
  return new Promise((done) => {
    dlg.addEventListener("close", () => {
      const yes = dlg.returnValue === "ok" && (!typed || match(input.value, typed));
      if (back?.isConnected) back.focus();
      done(yes);
    }, { once: true });
    dlg.showModal();
    (typed ? input : q("[data-op='ask-cancel']")).focus();
  });
}
