// The room page's two head restorations, as one linked file (the room's policy allows no inline script): the saved theme and the plain-words choice,
// set on <html> before first paint. The same rules as Base.astro's two inline scripts.
try { var t = localStorage.getItem("owd-theme"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch {}
try { var q = new URLSearchParams(location.search).get("plain"); if (q === "1" || (q !== "0" && localStorage.getItem("owd-plain") === "on")) document.documentElement.dataset.plain = "on"; } catch {}
