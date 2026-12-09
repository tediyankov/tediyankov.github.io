/* TM-GNN page: multiplex stack banner, architecture walk-through, evaluation diagram, benchmark charts.
   Data comes from ../seabird-foraging/static/data/ (map, network, layers). */
(function () {
  const $ = (id) => document.getElementById(id);
  const el = SB.el, tip = SB.tip;
  const COL = { for: "#d9822b", chl: "#2f8f6b", geo: "#5b5fc7" };

  // seeded PRNG for the schematic weights (same picture on every load)
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  const R = rng(7);
  const mat = (r, c) => Array.from({ length: r }, () => Array.from({ length: c }, () => (R() * 2 - 1)));
  const W_A = mat(16, 5), W_M = mat(16, 6), U_G = mat(16, 16), W_Z = mat(16, 6);
  const tanh = Math.tanh, sig = (x) => 1 / (1 + Math.exp(-x));
  // diverging cell colour for values in [-1, 1]: blue ↔ cream ↔ orange
  const cellColor = (v) => {
    const t = Math.max(-1, Math.min(1, v)), m = [246, 241, 230], a = t < 0 ? [47, 111, 168] : [200, 105, 28];
    const k = Math.pow(Math.abs(t), .75);
    return `rgb(${m.map((x, i) => Math.round(x + (a[i] - x) * k))})`;
  };

  let selectSite = () => {};

  Promise.all([SB.load("map"), SB.load("network"), SB.load("layers")]).then(([M, D, L]) => {
    const N = M.nodes, n = N.length;
    const isPatch = (i) => !N[i].c;
    const label = (i) => N[i].name;

    // adjacency helpers
    const flatDeg = new Map(), flatNb = Array.from({ length: n }, () => []);
    D.flat.forEach(([a, b, c]) => { flatNb[a].push([b, c]); flatNb[b].push([a, c]); });
    flatNb.forEach((l) => l.sort((x, y) => y[1] - x[1]));
    const layerNb = (pairs) => { const nb = Array.from({ length: n }, () => []); pairs.forEach(([a, b]) => { nb[a].push(b); nb[b].push(a); }); return nb; };
    const geoNb = layerNb(L.geo), chlNb = layerNb(L.chl);
    const monthDeg = D.snaps.map((s) => { const d = new Uint16Array(n); for (let k = 0; k < s.length; k += 2) { d[s[k]]++; d[s[k + 1]]++; } return d; });

    /* ── 1. multiplex stack ───────────────────────────────── */
    (function stack() {
      const host = $("stack");
      const VW = 1000, VH = 474, x0 = 235, w = 575, h = 118, sk = 170;
      const xs = N.map((d) => d.x), ys = N.map((d) => d.y);
      const xmin = Math.min(...xs), xmax = Math.max(...xs), ymin = Math.min(...ys), ymax = Math.max(...ys);
      // half linear, half rank: keeps the geography's order but spreads the dense Irish Sea cluster
      const rank = (arr) => { const o = [...arr.keys()].sort((a, b) => arr[a] - arr[b]), r = []; o.forEach((i, k) => (r[i] = k / (arr.length - 1))); return r; };
      const rx = rank(xs), ry = rank(ys);
      const U = N.map((d, i) => .45 * (d.x - xmin) / (xmax - xmin) + .55 * rx[i]), V = N.map((d, i) => .45 * (d.y - ymin) / (ymax - ymin) + .55 * ry[i]);
      const LAY = [
        { key: "for", name: "Foraging", sub: "monthly, changes in time" },
        { key: "chl", name: "Chlorophyll similarity", sub: "static", pairs: L.chl },
        { key: "geo", name: "Geographic proximity", sub: "static", pairs: L.geo },
      ];
      let spread = 1, month = 0, hover = -1, sel = -1;
      const svg = el("svg", { viewBox: `0 0 ${VW} ${VH}` }, host);
      const gPlanes = el("g", {}, svg), gPill = el("g", {}, svg), gLayers = LAY.map(() => el("g", {}, svg)), gHit = el("g", {}, svg);
      const yBase = (k) => 217 + (k - 1) * (8 + 157 * spread) - h / 2 + 18;
      const P = (i, k) => [x0 + U[i] * w + (1 - V[i]) * sk, yBase(k) + V[i] * h];

      function draw() {
        gPlanes.innerHTML = ""; gPill.innerHTML = "";
        LAY.forEach((lay, k) => {
          const y = yBase(k), c = COL[lay.key];
          el("path", { d: `M${x0 + sk},${y}L${x0 + sk + w},${y}L${x0 + w},${y + h}L${x0},${y + h}Z`, fill: c, "fill-opacity": .07, stroke: c, "stroke-opacity": .45, class: "plane" }, gPlanes);
          const t = el("text", { x: 24, y: y + h / 2 - 2, class: "plane-lab" }, gPlanes); t.textContent = lay.name;
          const s = el("text", { x: 24, y: y + h / 2 + 15, class: "plane-sub" }, gPlanes);
          s.textContent = lay.key === "for" ? `${SB.monthName(D.months[month])}, ${D.snaps[month].length / 2} pairs` : `${lay.sub}, ${lay.pairs.length} pairs`;
          el("rect", { x: 14, y: y + h / 2 - 16, width: 4, height: 36, rx: 2, fill: c }, gPlanes);
        });
        for (let i = 0; i < n; i++) {
          const [a, b] = [P(i, 0), P(i, 2)];
          el("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: "pillar" + (i === hover || i === sel ? " on" : ""), opacity: i === hover || i === sel ? null : (N[i].c ? .25 : .08) }, gPill);
        }
        LAY.forEach((lay, k) => drawLayer(k));
        gHit.innerHTML = "";
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
          const [x, y] = P(i, k);
          const c = el("circle", { cx: x, cy: y, r: 7, class: "hit" }, gHit);
          c.addEventListener("mouseenter", (ev) => { hover = i; draw(); showTip(i, ev); });
          c.addEventListener("mousemove", (ev) => showTip(i, ev));
          c.addEventListener("mouseleave", () => { hover = -1; tip.hide(); draw(); });
          c.addEventListener("click", () => { selectSite(i, true); });
        }
      }
      function drawLayer(k) {
        const g = gLayers[k], lay = LAY[k], c = COL[lay.key];
        g.innerHTML = "";
        const pairs = [];
        if (lay.key === "for") { const s = D.snaps[month]; for (let j = 0; j < s.length; j += 2) pairs.push([s[j], s[j + 1]]); }
        else lay.pairs.forEach((p) => pairs.push(p));
        const op = lay.key === "for" ? Math.max(.1, Math.min(.5, 60 / pairs.length)) : .55;
        const focus = hover >= 0 ? hover : sel;
        pairs.forEach(([a, b]) => {
          const [p, q] = [P(a, k), P(b, k)], on = a === focus || b === focus;
          el("line", { x1: p[0], y1: p[1], x2: q[0], y2: q[1], stroke: c, "stroke-width": lay.key === "for" ? .8 : 1.1, opacity: op, class: "e" + (on ? " on" : "") }, g);
        });
        for (let i = 0; i < n; i++) {
          const [x, y] = P(i, k);
          if (N[i].c) el("path", { d: SB.tri(x, y, 4.2), class: "nd col" + (i === focus ? " on" : "") }, g);
          else el("circle", { cx: x, cy: y, r: i === focus ? 3.6 : 2.4, class: "nd" + (i === focus ? " on" : "") }, g);
        }
      }
      function showTip(i, ev) {
        const fd = monthDeg[month][i];
        tip.show(`<b>${label(i)}</b>` + SB.rows([
          [`foraging (${SB.monthName(D.months[month])})`, fd + " links"],
          ["chlorophyll similarity", chlNb[i].length + " links"],
          ["geographic proximity", geoNb[i].length + " links"],
        ]) + `<span style="color:var(--soft);font-size:.78rem">click to follow it through the architecture</span>`, ev);
      }
      const ms = $("st-month"), lab = $("st-label"), pb = $("st-play");
      let timer = null;
      const setMonth = (m) => { month = m; ms.value = m; lab.textContent = SB.monthName(D.months[m]); draw(); };
      const icon = (p) => (pb.innerHTML = p ? '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z"/></svg>');
      const play = (on) => {
        clearInterval(timer); timer = null; icon(on); pb.setAttribute("aria-label", on ? "Pause" : "Play");
        if (on) timer = setInterval(() => { if (hover < 0) setMonth((month + 1) % D.months.length); }, 900);
      };
      pb.addEventListener("click", () => play(!timer));
      ms.addEventListener("input", () => { play(false); setMonth(+ms.value); });
      $("st-spread").addEventListener("input", (e) => { spread = e.target.value / 100; draw(); });
      stackSel = (i) => { sel = i; draw(); };
      setMonth(D.months.indexOf("2011-07"));
      if (!SB.reduced) play(true); else icon(false);
    })();

    /* ── 2. mini diagrams in "two kinds of structure" ─────── */
    (function minis() {
      const pts = [[20, 45], [45, 20], [50, 65], [75, 40]];
      const t = document.querySelector(".mini-t");
      const E = [[[0, 1], [1, 3], [2, 3]], [[0, 2], [1, 3], [0, 1]], [[0, 3], [2, 3], [1, 2]]];
      E.forEach((es, k) => {
        const g = el("g", { transform: `translate(${k * 80},0)` }, t);
        es.forEach(([a, b]) => el("line", { x1: pts[a][0], y1: pts[a][1], x2: pts[b][0], y2: pts[b][1], stroke: COL.for, "stroke-width": 2 }, g));
        pts.forEach(([x, y]) => el("circle", { cx: x, cy: y, r: 4, fill: "#fff", stroke: "var(--ink)" }, g));
        const tx = el("text", { x: 48, y: 88, "text-anchor": "middle", "font-size": 10, fill: "var(--soft)" }, g); tx.textContent = "t" + (k + 1);
      });
      const m = document.querySelector(".mini-m");
      [["for", [[0, 1], [2, 3]]], ["chl", [[0, 2], [1, 3]]], ["geo", [[0, 1], [1, 2], [2, 3]]]].forEach(([key, es], k) => {
        const g = el("g", { transform: `translate(${30 + k * 6},${k * 24}) scale(1,.32) skewX(-40)` }, m);
        el("rect", { x: 40, y: 8, width: 120, height: 70, fill: COL[key], "fill-opacity": .08, stroke: COL[key], "stroke-opacity": .5 }, g);
        const q = [[60, 25], [100, 20], [80, 60], [140, 50]];
        es.forEach(([a, b]) => el("line", { x1: q[a][0], y1: q[a][1], x2: q[b][0], y2: q[b][1], stroke: COL[key], "stroke-width": 2.4 }, g));
        q.forEach(([x, y]) => el("ellipse", { cx: x, cy: y, rx: 4, ry: 8, fill: "#fff", stroke: "var(--ink)" }, g));
      });
    })();

    /* ── 3. architecture walk-through ─────────────────────── */
    (function arch() {
      const sA = $("svg-a"), sB = $("svg-b"), sC = $("svg-c"), sD = $("svg-d");
      const sitesel = $("site");
      const order = [...N.keys()].filter(isPatch).sort((a, b) => N[a].rank - N[b].rank).concat([...N.keys()].filter((i) => N[i].c));
      sitesel.innerHTML = order.map((i) => `<option value="${i}">${label(i)}${N[i].c ? " (colony)" : ""}</option>`).join("");
      let site = N.findIndex((d) => d.id === "patch_45"), step = -1, timer = null, raf = null;
      const arrowDefs = (svg) => {
        const d = el("defs", {}, svg), mk = el("marker", { id: "arr", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse" }, d);
        el("path", { d: "M0,0L10,5L0,10z", fill: "var(--ink)" }, mk);
      };
      const strip = (svg, x, y, vals, cw = 7, chh = 7, vertical = true) => {
        const g = el("g", {}, svg);
        vals.forEach((v, k) => el("rect", { x: vertical ? x : x + k * cw, y: vertical ? y + k * chh : y, width: cw, height: chh, fill: cellColor(v), class: "cell" }, g));
        return g;
      };
      const txt = (svg, x, y, s, attrs = {}) => { const t = el("text", { x, y, ...attrs }, svg); t.textContent = s; return t; };

      // schematic quantities for a site
      function features(i) { return isPatch(i) ? (L.cov[i] || [null, null, null, null, null]) : [0, 0, 0, 0, 0]; }
      function embed(i) { const x = features(i).map((v) => v ?? 0); return W_A.map((r) => tanh(r.reduce((s, w, j) => s + w * x[j], 0) * 1.6)); }
      function staticZ(i) {
        const e = embed(i), nb = [...flatNb[i].slice(0, 5).map((p) => p[0]), ...chlNb[i], ...geoNb[i]];
        const agg = Array(16).fill(0);
        nb.forEach((j) => embed(j).forEach((v, k) => (agg[k] += v / Math.max(1, nb.length))));
        return e.map((v, k) => tanh(.6 * v + .9 * agg[k]));
      }
      function hidden(i) { // GRU-like update driven by the site's monthly activity
        let hS = staticZ(i); const cols = [];
        const mx = Math.max(1, ...monthDeg.map((d) => d[i]));
        for (let t = 0; t < D.months.length; t++) {
          const deg = monthDeg[t][i] / mx, nbDeg = monthDeg[t].reduce((s, v) => s + v, 0) / (n * 40);
          const m = [deg, nbDeg, Math.sin(t / 3), deg * deg, deg > 0 ? 1 : 0, (t % 6) / 6];
          const zt = W_Z.map((r) => sig(r.reduce((s, w, j) => s + w * m[j], 0) * 1.5 - .4 + deg * 1.5));
          const cand = W_M.map((r, k) => tanh(r.reduce((s, w, j) => s + w * m[j], 0) * 1.4 + U_G[k].reduce((s, w, j) => s + w * hS[j], 0) * .25));
          hS = hS.map((v, k) => (1 - zt[k]) * v + zt[k] * cand[k]);
          cols.push(hS.slice());
        }
        return cols;
      }
      const partner = (i) => (flatNb[i][0] ? flatNb[i][0][0] : geoNb[i][0] ?? (i + 1) % n);

      function drawA(i, k = 1) {
        sA.innerHTML = ""; arrowDefs(sA);
        const f = features(i), names = L.cov_names;
        txt(sA, 0, 12, label(i), { "font-style": "italic", "font-size": 11 });
        if (!isPatch(i)) txt(sA, 0, 30, "colony: no covariates (zeros)", { class: "m" });
        names.forEach((nm, j) => {
          const y = 30 + j * 30, v = f[j];
          txt(sA, 0, y + 4, nm, { class: "m", "font-size": 9.5 });
          el("line", { x1: 50, x2: 50, y1: y + 8, y2: y + 22, stroke: "#c9ced4" }, sA);
          if (v === null) { txt(sA, 52, y + 19, "n/a", { class: "m", "font-size": 9 }); return; }
          const wv = Math.max(-2.5, Math.min(2.5, v)) * 16 * k;
          el("rect", { x: wv < 0 ? 50 + wv : 50, y: y + 9, width: Math.abs(wv), height: 12, rx: 2, fill: v < 0 ? "#2f6fa8" : "#c8691c", opacity: .85 }, sA);
          txt(sA, 50 + (wv < 0 ? wv - 3 : wv + 3), y + 19, (v > 0 ? "+" : "") + v.toFixed(1), { "font-size": 9, "text-anchor": wv < 0 ? "end" : "start", class: "m" });
        });
        el("path", { d: "M100 105 H122", class: "ar" }, sA);
        el("rect", { x: 124, y: 70, width: 14, height: 70, rx: 3, class: "blk" }, sA);
        el("rect", { x: 144, y: 78, width: 14, height: 54, rx: 3, class: "blk" }, sA);
        txt(sA, 141, 156, "MLP", { "text-anchor": "middle", class: "m" });
        el("path", { d: "M160 105 H182", class: "ar" }, sA);
        strip(sA, 186, 49, embed(i).map((v) => v * k), 12, 7);
        txt(sA, 192, 176, "x", { "text-anchor": "middle", "font-style": "italic" });
        txt(sA, 192, 188, "64-d", { "text-anchor": "middle", class: "m", "font-size": 9 });
      }

      function drawB(i, k = 1) {
        sB.innerHTML = ""; arrowDefs(sB);
        const cx = 66, cy = 108;
        const groups = [
          ["for", flatNb[i].slice(0, 4).map((p) => [p[0], p[1]]), -160, "foraging history"],
          ["chl", chlNb[i].slice(0, 4).map((j) => [j, 1]), -62, "chlorophyll"],
          ["geo", geoNb[i].slice(0, 4).map((j) => [j, 1]), 90, "proximity"],
        ];
        groups.forEach(([key, nb, a0, nm]) => {
          const mx = Math.max(1, ...nb.map((d) => d[1]));
          nb.forEach(([j, w], q) => {
            const ang = (a0 + (q - (nb.length - 1) / 2) * 22) * Math.PI / 180, r = 50;
            const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r;
            const lw = 1 + 3.2 * Math.sqrt(w / mx);
            el("line", { x1: x, y1: y, x2: cx, y2: cy, stroke: COL[key], "stroke-width": lw, opacity: .75 }, sB);
            if (k < 1) { const f = k; el("circle", { cx: x + (cx - x) * f, cy: y + (cy - y) * f, r: 2.6, class: "flow" }, sB); }
            if (N[j].c) el("path", { d: SB.tri(x, y, 5), fill: "var(--ink)" }, sB);
            else el("circle", { cx: x, cy: y, r: 4.5, fill: "#fff", stroke: COL[key], "stroke-width": 1.4 }, sB);
          });
          const ang = a0 * Math.PI / 180;
          if (key === "for") nm.split(" ").forEach((w, q) => txt(sB, 0, 44 + q * 11, w, { "font-size": 9, fill: COL[key] }));
          else txt(sB, cx + Math.cos(ang) * 74, cy + Math.sin(ang) * 74 + 3, nm, { "text-anchor": "middle", "font-size": 9, fill: COL[key] });
        });
        el("circle", { cx, cy, r: 8, fill: "var(--hi)", stroke: "var(--ink)", "stroke-width": 1.4 }, sB);
        // three GAT chips → mean → z
        ["for", "chl", "geo"].forEach((key, q) => {
          el("rect", { x: 150, y: 52 + q * 34, width: 34, height: 20, rx: 4, fill: "#fff", stroke: COL[key], "stroke-width": 1.4 }, sB);
          txt(sB, 167, 66 + q * 34, "GAT", { "text-anchor": "middle", "font-size": 9 });
          el("path", { d: `M184 ${62 + q * 34} L200 100`, stroke: COL[key], fill: "none" }, sB);
        });
        el("circle", { cx: 204, cy: 100, r: 7, fill: "#fff", stroke: "var(--ink)" }, sB);
        txt(sB, 204, 103.5, "μ", { "text-anchor": "middle", "font-size": 10 });
        el("path", { d: "M211 100 H220", class: "ar" }, sB);
        strip(sB, 222, 44, staticZ(i).map((v) => v * Math.min(1, k * 1.2)), 12, 7);
        txt(sB, 228, 171, "z", { "text-anchor": "middle", "font-style": "italic" });
        txt(sB, 167, 162, "× 2 layers", { "text-anchor": "middle", class: "m", "font-size": 9 });
      }

      function drawC(i, k = 1) {
        sC.innerHTML = ""; arrowDefs(sC);
        const H = hidden(i), T = D.months.length, x0 = 40, cw = (410 - x0) / T, upto = Math.round(k * T);
        const mx = Math.max(1, ...monthDeg.map((d) => d[i]));
        txt(sC, 0, 12, "monthly foraging links of " + label(i), { class: "m", "font-size": 9.5 });
        for (let t = 0; t < T; t++) {
          const v = monthDeg[t][i] / mx, bh = 2 + 34 * v;
          el("rect", { x: x0 + t * cw + .4, y: 54 - bh, width: cw - .8, height: bh, fill: COL.for, opacity: t < upto ? .9 : .25 }, sC);
        }
        // year ticks
        let lastY = "";
        D.months.forEach((m, t) => { const y = m.slice(0, 4); if (y !== lastY && +y % 3 === 2) txt(sC, x0 + t * cw, 66, y, { "font-size": 8.5, class: "m" }); lastY = y; });
        // GRU row
        txt(sC, 0, 88, "GRU", { "font-size": 9.5 });
        const gx = x0 + Math.min(upto, T - 1) * cw;
        el("rect", { x: gx - 7, y: 74, width: 14 + cw, height: 20, rx: 4, fill: "#fff", stroke: COL.for, "stroke-width": 1.4 }, sC);
        el("path", { d: `M${gx + cw / 2} 58 V72`, class: "ar" }, sC);
        el("path", { d: `M${gx + cw / 2} 96 V104`, class: "ar" }, sC);
        // hidden state heat map: rows = 16 dims, columns = months
        txt(sC, 0, 112, "h", { "font-style": "italic" });
        txt(sC, 0, 124, "64-d", { class: "m", "font-size": 8.5 });
        const z0 = staticZ(i);
        for (let r = 0; r < 16; r++) {
          el("rect", { x: x0 - 9, y: 106 + r * 5.6, width: 7, height: 5.6, fill: cellColor(z0[r]), class: "cell" }, sC);
          for (let t = 0; t < upto; t++) el("rect", { x: x0 + t * cw, y: 106 + r * 5.6, width: cw + .2, height: 5.6, fill: cellColor(H[t][r]) }, sC);
        }
        txt(sC, x0 - 5, 206, "z", { "text-anchor": "middle", "font-style": "italic", "font-size": 9 });
        if (upto >= T) txt(sC, 410, 206, "h₇₂", { "text-anchor": "end", "font-style": "italic", "font-size": 9.5 });
      }

      function drawD(i, k = 1) {
        sD.innerHTML = ""; arrowDefs(sD);
        const j = partner(i), hi = hidden(i).at(-1), hj = hidden(j).at(-1);
        txt(sD, 0, 12, label(i), { "font-size": 9.5, "font-style": "italic" });
        txt(sD, 0, 24, "+ " + label(j), { "font-size": 9.5, "font-style": "italic" });
        txt(sD, 0, 36, "its most frequent partner", { class: "m", "font-size": 8.5 });
        strip(sD, 8, 46, hi, 10, 6.5);
        strip(sD, 20, 46, hj, 10, 6.5);
        txt(sD, 19, 166, "hᵢ ‖ hⱼ", { "text-anchor": "middle", "font-size": 9.5, "font-style": "italic" });
        txt(sD, 19, 178, "128-d", { "text-anchor": "middle", class: "m", "font-size": 8.5 });
        el("path", { d: "M34 98 H50", class: "ar" }, sD);
        [[52, 60, 76], [76, 70, 56], [100, 80, 36]].forEach(([x, y, hh]) => el("rect", { x, y, width: 16, height: hh, rx: 3, class: "blk" }, sD));
        txt(sD, 86, 152, "MLP", { "text-anchor": "middle", class: "m" });
        el("path", { d: "M118 98 H136", class: "ar" }, sD);
        // score dial
        const r = 24, cx = 166, cy = 104, a = Math.PI * (1 - .82 * k);
        el("path", { d: `M${cx - r},${cy} A${r},${r} 0 0,1 ${cx + r},${cy}`, fill: "none", stroke: "#e2e5e9", "stroke-width": 7 }, sD);
        el("path", { d: `M${cx - r},${cy} A${r},${r} 0 0,1 ${cx + r * Math.cos(a)},${cy - r * Math.sin(a)}`, fill: "none", stroke: "var(--ink)", "stroke-width": 7 }, sD);
        txt(sD, cx, cy + 18, "p(i, j)", { "text-anchor": "middle", "font-style": "italic" });
        txt(sD, cx, cy + 31, "co-foraging", { "text-anchor": "middle", class: "m", "font-size": 8.5 });
      }

      const draws = [drawA, drawB, drawC, drawD];
      const TEXT = [
        (i) => isPatch(i)
          ? `<b>${label(i)}</b> enters with five standardised covariates. A two-layer MLP projects them to a 64-dimensional embedding.`
          : `<b>${label(i)}</b> is a colony on land, so it has no ocean covariates; its embedding starts from zeros and is shaped by its edges.`,
        (i) => `Two rounds of graph attention run over all three edge types at once, each with its own GAT. <b>${label(i)}</b> has ${flatNb[i].length} foraging partners over the whole record, ${chlNb[i].length} chlorophyll links and ${geoNb[i].length} proximity links (four of each shown). Their messages are averaged into a static embedding z.`,
        (i) => { const act = monthDeg.filter((d) => d[i] > 0).length; return `z sets both the GRU's first hidden state and the first node inputs. The encoder then steps through all ${D.months.length} months. Each month, a GAT gathers messages from <b>${label(i)}</b>'s co-foraging neighbours (it was active in ${act} of them), and the GRU decides what to keep from earlier months.`; },
        (i) => `To score a pair, the final hidden states of the two sites are normalised and concatenated, and a three-layer MLP outputs the probability that birds link them. Here: <b>${label(i)}</b> and ${label(partner(i))}.`,
      ];
      const archEl = $("arch"), steps = [...document.querySelectorAll("#fw-steps li")], stages = [...archEl.querySelectorAll(".stage")];
      const DUR = [1600, 2000, 4200, 1800];

      function setStep(s, animate = true) {
        cancelAnimationFrame(raf);
        step = s;
        archEl.classList.add("running");
        stages.forEach((st, k) => { st.classList.toggle("on", k === s); st.classList.toggle("done", k < s); });
        steps.forEach((li, k) => { li.classList.toggle("on", k === s); li.classList.toggle("done", k < s); });
        $("fw-text").innerHTML = TEXT[s](site);
        draws.forEach((d, k) => { if (k !== s) d(site, 1); });
        if (!animate || SB.reduced) { draws[s](site, 1); return; }
        const t0 = performance.now();
        const tick = (now) => {
          const p = Math.min(1, (now - t0) / DUR[s]);
          draws[s](site, p);
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      }
      function stopAll() { clearTimeout(timer); timer = null; icon(false); }
      const pb = $("fw-play");
      const icon = (p) => { pb.innerHTML = p ? '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z"/></svg>'; pb.setAttribute("aria-label", p ? "Pause" : "Play the forward pass"); };
      function run(from = 0) {
        stopAll(); icon(true);
        const go = (s) => {
          if (s > 3) { stopAll(); return; }
          setStep(s);
          timer = setTimeout(() => go(s + 1), DUR[s] + 1500);
        };
        go(from);
      }
      pb.addEventListener("click", () => (timer ? stopAll() : run(step >= 3 || step < 0 ? 0 : step)));
      stages.forEach((st, k) => st.addEventListener("click", () => { stopAll(); setStep(k); }));
      steps.forEach((li, k) => li.addEventListener("click", () => { stopAll(); setStep(k); }));
      sitesel.addEventListener("change", () => selectSite(+sitesel.value, false));

      selectSite = (i, scroll) => {
        site = i; sitesel.value = i; stackSel(i);
        if (step < 0) draws.forEach((d) => d(site, 1)); else setStep(step, false);
        if (step >= 0) $("fw-text").innerHTML = TEXT[step](site);
        if (scroll) document.getElementById("architecture").scrollIntoView({ behavior: SB.reduced ? "auto" : "smooth", block: "start" });
      };
      sitesel.value = site;
      draws.forEach((d) => d(site, 1));
      stackSel(site);
      $("fw-text").innerHTML = "Press play to run a forward pass for " + label(site) + ", the most critical patch in the seabird network.";
      SB.onView(archEl, () => { if (!SB.reduced) run(0); }, "-30%");
    })();
  });
  let stackSel = () => {};

  /* ── 4. evaluation diagram ──────────────────────────────── */
  (function evals() {
    const tH = $("ev-time"), nH = $("ev-nodes"); if (!tH) return;
    const svgT = el("svg", { viewBox: "0 0 520 120" }, tH), svgN = el("svg", { viewBox: "0 0 260 200" }, nH);
    const C = { train: "#2f6fa8", val: "#9fb4c8", test: "#d9822b", out: "#d9822b" };
    function draw(mode) {
      svgT.innerHTML = ""; svgN.innerHTML = "";
      const segs = mode === "tr" ? [["train", 49, "train: 49 snapshots, 49,481 edges"], ["val", 6, "val: 6"], ["test", 11, "test: 11 snapshots, 22,245 edges"]]
        : [["train", 71, "train: 82,034 edges among 70 sites"], ["test", 10, "test: 8,684 edges touching 12 unseen sites"]];
      const tot = segs.reduce((s, d) => s + d[1], 0), W = 500;
      let x = 10;
      const t = el("text", { x: 10, y: 16, class: "m" }, svgT); t.textContent = mode === "tr" ? "snapshots in time order →" : "edges used";
      segs.forEach(([k, v, lab], q) => {
        const w = (v / tot) * W;
        el("rect", { x, y: 26, width: w - 2, height: 30, rx: 4, fill: C[k] }, svgT);
        const tt = el("text", { x: q === segs.length - 1 ? x + w - 2 : x, y: 76 + (k === "val" ? 18 : 0), "text-anchor": q === segs.length - 1 ? "end" : "start" }, svgT); tt.textContent = lab;
        x += w;
      });
      // nodes: 82 dots, 12 held out in inductive mode (schematic positions)
      const out = new Set(mode === "in" ? [3, 9, 17, 22, 30, 38, 44, 51, 59, 63, 70, 77] : []);
      for (let i = 0; i < 82; i++) {
        const cx = 22 + (i % 10) * 24, cy = 18 + Math.floor(i / 10) * 20;
        el("circle", { cx, cy, r: 6.5, fill: out.has(i) ? "#fff" : C.train, stroke: out.has(i) ? C.out : "#fff", "stroke-width": out.has(i) ? 2 : 1, "stroke-dasharray": out.has(i) ? "2 2" : null }, svgN);
      }
      const tn = el("text", { x: 130, y: 196, "text-anchor": "middle", class: "m" }, svgN);
      tn.textContent = mode === "in" ? "70 sites seen in training, 12 held out" : "all 82 sites seen in training";
      $("ev-cap").textContent = mode === "tr"
        ? "Transductive: every site is known, and the model must predict edges in months it has not seen."
        : "Inductive: 12 sites never appear in training. The model must predict their edges from covariates and the edges of their neighbours. Held-out sites shown schematically.";
    }
    document.querySelectorAll("#ev-ctl button").forEach((b) => b.addEventListener("click", () => {
      document.querySelectorAll("#ev-ctl button").forEach((o) => o.setAttribute("aria-pressed", o === b)); draw(b.dataset.m);
    }));
    draw("tr");
  })();

  /* ── 5. benchmark + ladder (Table 2 of the report) ──────── */
  const MODELS = [
    ["Common neighbours", { roc: [.386, .828], ap: [.500, .916], f1: [.667, .879] }],
    ["Gravity model", { roc: [.912, .834], ap: [.867, .934], f1: [.871, .859] }],
    ["Single-layer GCN", { roc: [.768, .841], ap: [.632, .938], f1: [.819, .857] }],
    ["Multiplex GCN", { roc: [.511, .843], ap: [.465, .928], f1: [.685, .868] }],
    ["Temporal GNN", { roc: [.863, .851], ap: [.738, .940], f1: [.856, .850] }],
    ["TM-GNN", { roc: [.922, .872], ap: [.881, .939], f1: [.882, .898] }],
  ];
  const MET = { roc: "ROC-AUC", ap: "AP", f1: "F1" };
  (function bench() {
    const host = $("bench"), ctl = $("bm-ctl"); if (!host) return;
    let met = "roc", set = 0;
    ctl.innerHTML = Object.entries(MET).map(([k, v]) => `<button data-k="${k}" aria-pressed="${k === met}">${v}</button>`).join("") +
      `<span class="sep"></span><button data-s="0" aria-pressed="true">Unseen sites</button><button data-s="1" aria-pressed="false">Future months</button>`;
    const W = host.clientWidth < 600 ? 420 : 720, rowH = 36, top = 8, H = top + MODELS.length * rowH + 34, x0 = 150, x1 = W - 60;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, host);
    const X = (v) => x0 + v * (x1 - x0);
    [0, .25, .5, .75, 1].forEach((v) => {
      el("line", { x1: X(v), x2: X(v), y1: top, y2: H - 28, class: v ? "grid" : "axis" }, svg);
      const t = el("text", { x: X(v), y: H - 12, "text-anchor": "middle", class: "muted" }, svg); t.textContent = v.toFixed(2);
    });
    const half = el("line", { y1: top, y2: H - 28, class: "ref" }, svg);
    const rows = MODELS.map(([name, m], i) => {
      const y = top + i * rowH;
      const t = el("text", { x: x0 - 10, y: y + 22, "text-anchor": "end" }, svg); t.textContent = name;
      const b = el("rect", { x: x0, y: y + 8, height: 20, rx: 4, class: "bar" }, svg);
      const v = el("text", { y: y + 23 }, svg);
      const hit = el("rect", { x: 0, y, width: W, height: rowH, fill: "transparent" }, svg);
      hit.addEventListener("mousemove", (ev) => tip.show(`<b>${name}</b>` + SB.rows(Object.entries(MET).flatMap(([k, lab]) => [[`${lab}, unseen sites`, m[k][0].toFixed(3)], [`${lab}, future months`, m[k][1].toFixed(3)]])), ev));
      hit.addEventListener("mouseleave", () => tip.hide());
      return { t, b, v, m };
    });
    function draw() {
      const vals = rows.map((r) => r.m[met][set]), best = Math.max(...vals);
      rows.forEach((r, i) => {
        const val = vals[i], isBest = val === best;
        r.b.style.width = X(val) - x0 + "px";
        r.b.setAttribute("width", X(val) - x0);
        r.b.setAttribute("fill", isBest ? "var(--ink)" : i === 5 ? "#5a6f8c" : "#bcc6d1");
        r.v.setAttribute("x", X(val) + 6); r.v.textContent = val.toFixed(3);
        r.v.setAttribute("class", isBest ? "" : "muted");
        r.t.setAttribute("font-weight", i === 5 ? "bold" : "normal");
      });
      half.setAttribute("x1", X(.5)); half.setAttribute("x2", X(.5));
    }
    ctl.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.k) { met = b.dataset.k; ctl.querySelectorAll("[data-k]").forEach((o) => o.setAttribute("aria-pressed", o === b)); }
      else { set = +b.dataset.s; ctl.querySelectorAll("[data-s]").forEach((o) => o.setAttribute("aria-pressed", o === b)); }
      draw();
    }));
    draw();
  })();

  (function ladder() {
    const host = $("ladder"); if (!host) return;
    const steps = [["Single-layer GCN", "–", "–", .841, .768], ["Multiplex GCN", "✓", "–", .843, .511], ["Temporal GNN", "–", "✓", .851, .863], ["TM-GNN", "✓", "✓", .872, .922]];
    const ctl = document.createElement("div"); ctl.className = "chart-controls";
    ctl.innerHTML = `<button aria-pressed="true" data-s="3">Future months</button><button aria-pressed="false" data-s="4">Unseen sites</button>`;
    host.before(ctl);
    const narrow = host.clientWidth < 600, W = narrow ? 420 : 720, H = narrow ? 274 : 250, x0 = narrow ? 44 : 70, x1 = W - 20, y0 = 16, y1 = 160;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, host);
    const cw = (x1 - x0) / steps.length;
    const gAx = el("g", {}, svg), gB = el("g", {}, svg);
    steps.forEach(([nm, mx, tm], i) => {
      const cx = x0 + cw * i + cw / 2;
      const t = el("text", { x: cx, y: y1 + 22, "text-anchor": "middle", "font-weight": i === 3 ? "bold" : "normal" }, svg);
      const sp = nm.lastIndexOf(" "), lines = narrow && sp > 0 ? [nm.slice(0, sp), nm.slice(sp + 1)] : [nm];
      lines.filter(Boolean).forEach((s, q) => { const ts = el("tspan", { x: cx, dy: q ? 15 : 0 }, t); ts.textContent = s; });
      const a = el("text", { x: cx, y: y1 + (narrow ? 60 : 44), "text-anchor": "middle", class: "muted" }, svg);
      (narrow ? [`layers ${mx}`, `time ${tm}`] : [`layers ${mx}   time ${tm}`]).forEach((s, q) => { const ts = el("tspan", { x: cx, dy: q ? 14 : 0 }, a); ts.textContent = s; });
    });
    function draw(k) {
      gAx.innerHTML = ""; gB.innerHTML = "";
      const vs = steps.map((s) => s[k]), lo = k === 3 ? .82 : .4, hi = k === 3 ? .88 : 1;
      const Y = (v) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
      [lo, (lo + hi) / 2, hi].forEach((v) => {
        el("line", { x1: x0, x2: x1, y1: Y(v), y2: Y(v), class: "grid" }, gAx);
        const t = el("text", { x: x0 - 8, y: Y(v) + 4, "text-anchor": "end", class: "muted" }, gAx); t.textContent = v.toFixed(2);
      });
      const pts = vs.map((v, i) => [x0 + cw * i + cw / 2, Y(v)]);
      el("polyline", { points: pts.map((p) => p.join(",")).join(" "), fill: "none", stroke: "#9aa8b8", "stroke-width": 2 }, gB);
      pts.forEach(([x, y], i) => {
        el("line", { x1: x, x2: x, y1: y + 9, y2: y1, stroke: "#e1e4e8", "stroke-width": 1 }, gB);
        el("circle", { cx: x, cy: y, r: 8, fill: i === 3 ? "var(--ink)" : "#9aa8b8", stroke: "#fff", "stroke-width": 2 }, gB);
        const t = el("text", { x: x + 14, y: y + 4 }, gB); t.textContent = vs[i].toFixed(3);
        if (i) { const d = vs[i] - vs[i - 1], dt = el("text", { x: x - cw / 2, y: Math.min(y, pts[i - 1][1]) - 14, "text-anchor": "middle", class: "muted", "font-size": 11 }, gB); dt.textContent = (d >= 0 ? "+" : "−") + Math.abs(d).toFixed(3); }
      });
    }
    ctl.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      ctl.querySelectorAll("button").forEach((o) => o.setAttribute("aria-pressed", o === b)); draw(+b.dataset.s);
    }));
    draw(3);
  })();

  /* ── reveal ─────────────────────────────────────────────── */
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "-60px" });
  document.querySelectorAll(".reveal").forEach((r) => io.observe(r));
})();
