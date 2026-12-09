/* Shared helpers for the seabird-foraging and tm-gnn pages: data loading, SVG maps, tooltip, colours.
   Map coordinates come from static/data/map.json (projection documented in _build/build_data.py).
   One map unit ≈ 2.21 km. */
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const script = document.currentScript.src;
  const DATA = script.replace(/js\/map\.js.*$/, "data/");
  const cache = {};

  const SB = (window.SB = {
    KM: 110.57 / 50,
    load: (name) => (cache[name] = cache[name] || fetch(DATA + name + ".json").then((r) => r.json())),

    el(tag, attrs = {}, parent) {
      const e = document.createElementNS(NS, tag);
      for (const k in attrs) e.setAttribute(k, attrs[k]);
      if (parent) parent.appendChild(e);
      return e;
    },

    /* colony colours (fixed by colony, never by rank) */
    colonyColor(id) {
      return { colony_sk: "#d9822b", colony_cp: "#2f6fa8", colony_rum: "#2f8f6b", colony_lun: "#a05fc6" }[id] || "#7a8590";
    },

    /* diverging importance colour: negative → blue, 0 → warm grey, positive → orange */
    divColor(v, lo = -2.7, hi = 1.9) {
      const mid = [201, 196, 187], neg = [47, 111, 168], pos = [200, 105, 28];
      const t = v >= 0 ? Math.min(1, v / hi) : Math.min(1, v / lo);
      const end = v >= 0 ? pos : neg;
      const c = mid.map((m, i) => Math.round(m + (end[i] - m) * Math.pow(t, 0.8)));
      return `rgb(${c})`;
    },

    /* build a base map inside `host`. Returns layer groups. */
    map(host, M, opt = {}) {
      host.innerHTML = "";
      const svg = SB.el("svg", { viewBox: opt.viewBox || `0 0 ${M.w} ${M.h}`, preserveAspectRatio: "xMidYMid slice" }, host);
      const g = {};
      g.svg = svg;
      SB.el("path", { d: M.land, class: "land" }, svg);
      if (opt.mpa) g.mpa = SB.el("path", { d: M.mpa, class: "mpa", "fill-rule": "evenodd" }, svg);
      g.edges = SB.el("g", {}, svg);
      g.under = SB.el("g", {}, svg);
      g.nodes = SB.el("g", {}, svg);
      g.over = SB.el("g", {}, svg);
      if (opt.nodes !== false) SB.drawNodes(g.nodes, M, opt);
      return g;
    },

    tri(x, y, r) {
      return `M${x},${y - r}L${x + r * 0.87},${y + r * 0.5}L${x - r * 0.87},${y + r * 0.5}Z`;
    },

    drawNodes(g, M, opt = {}) {
      const r = opt.r || 2.2;
      M.nodes.forEach((n, i) => {
        if (n.c) {
          SB.el("path", { d: SB.tri(n.x, n.y, r * 1.9), class: "colony", "data-i": i }, g);
          if (opt.labels && n.id !== "colony_skok" && n.id !== "colony_ram") { // these two sit next to Skomer
            const t = SB.el("text", { x: n.x + r * 2.6, y: n.y + r * 1.4, class: "col-lab", "font-size": opt.fs || r * 4.2, "stroke-width": (opt.fs || r * 4.2) / 4 }, g);
            t.textContent = n.name;
          }
        } else SB.el("circle", { cx: n.x, cy: n.y, r, class: "node", "data-i": i }, g);
      });
    },

    /* fit a viewBox around points [[x,y],...] with padding, forcing an aspect ratio w/h */
    fit(pts, pad, aspect = 1, minSize = 60) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      let w = Math.max(x1 - x0 + pad * 2, minSize), h = Math.max(y1 - y0 + pad * 2, minSize);
      if (w / h > aspect) h = w / aspect; else w = h * aspect;
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      return [cx - w / 2, cy - h / 2, w, h];
    },

    /* tooltip */
    tip: {
      el: null,
      show(html, ev) {
        const t = (this.el = this.el || document.getElementById("tooltip"));
        t.innerHTML = html; t.hidden = false;
        const r = t.getBoundingClientRect();
        let x = ev.clientX + 14, y = ev.clientY + 14;
        if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - 14;
        if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - 14;
        t.style.left = x + "px"; t.style.top = y + "px";
      },
      hide() { if (this.el) this.el.hidden = true; },
    },

    rows: (pairs) => "<table>" + pairs.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("") + "</table>",

    monthName(m) {
      const [y, mm] = m.split("-");
      return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+mm - 1] + " " + y;
    },

    /* run cb once when el scrolls into view */
    onView(el, cb, margin = "100px") {
      if (!el) return;
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.disconnect(); cb(); } }), { rootMargin: margin });
      io.observe(el);
    },

    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
  });
  document.documentElement.classList.add("js");
})();
