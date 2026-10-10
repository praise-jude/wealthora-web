/*
 * Wealthora Bet AI Tips widget. Paste where the tips should appear:
 *   <script src="https://www.wealthorabet.com/widget.js" data-theme="dark" data-tips="5" async></script>
 * data-theme: "dark" (default) or "light". data-tips: 3 to 10. data-height: pixels (default 430).
 */
(function () {
  var s = document.currentScript;
  if (!s) return;
  var base = s.src.replace(/\/widget\.js.*$/, "");
  var theme = s.getAttribute("data-theme") === "light" ? "light" : "dark";
  var n = Math.min(10, Math.max(3, parseInt(s.getAttribute("data-tips") || "5", 10) || 5));
  var h = parseInt(s.getAttribute("data-height") || "", 10) || 120 + n * 62;
  var f = document.createElement("iframe");
  f.src = base + "/embed/tips?theme=" + theme + "&n=" + n;
  f.title = "AI football tips by Wealthora Bet";
  f.loading = "lazy";
  f.style.cssText = "width:100%;max-width:420px;height:" + h + "px;border:0;border-radius:12px;overflow:hidden;display:block";
  s.parentNode.insertBefore(f, s.nextSibling);
})();
