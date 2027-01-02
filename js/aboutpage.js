// The landing page's own script (about.html). Small on purpose: the page works without it, only less smoothly.
(function () {
  "use strict";
  // The words typed here go to the app in a note in this browser (js/ws/arrive.js takes it, once), never in the address.
  document.getElementById("ask").addEventListener("submit", function (e) {
    e.preventDefault();
    var words = document.getElementById("words").value.trim();
    try { if (words) localStorage.setItem("tobler.ask", JSON.stringify({ at: Date.now(), words: words })); } catch (x) { /* storage blocked: the app opens without them */ }
    location.assign("app");
  });
  // The example's own report: a stored analysis, opened as any shared one is (the code after the #, js/share.js).
  document.getElementById("example").addEventListener("click", function () {
    var b = this; b.disabled = true;
    fetch("data/examples/granary-wind-farm.txt").then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (code) { b.disabled = false; location.assign("report#" + code.trim()); })
      .catch(function () { b.disabled = false; b.textContent = "It didn't load. Try again"; });
  });
  // While the page is read, the app's code is fetched quietly, so Try Tobler opens at once. Not on a metered connection.
  function ahead() {
    if (navigator.connection && navigator.connection.saveData) return;
    fetch("app", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (html) {
      var re = /<link rel="(modulepreload|stylesheet)" href="([^"]+)"/g, m;
      while ((m = re.exec(html))) {
        var l = document.createElement("link"); l.rel = "prefetch"; l.href = m[2]; l.as = m[1] === "stylesheet" ? "style" : "script";
        if (m[1] === "modulepreload") l.crossOrigin = "anonymous";
        document.head.append(l);
      }
    }).catch(function () { /* it loads when it's opened */ });
  }
  addEventListener("load", function () { setTimeout(ahead, 1500); });
})();
