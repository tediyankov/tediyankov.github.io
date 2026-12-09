/* Seabird foraging page: flock replay, network explorer, model chart, resilience experiments, MPA map. */
(function () {
  const $ = (id) => document.getElementById(id);
  const el = SB.el, tip = SB.tip;
  const fmt = (v, d = 2) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);

  /* ── flock replay ─────────────────────────────────────────── */
  Promise.all([SB.load("map"), SB.load("flock")]).then(([M, F]) => {
    const host = $("flock-map"); if (!host) return;
    const N = M.nodes;
    const cols = [...new Set(F.birds.map((b) => b.c))].sort((a, b) => N[a].name.localeCompare(N[b].name));
    const all = F.birds.flatMap((b) => b.p.map((p) => [p[0], p[1]])).sort((a, b) => a[0] - b[0]);
    // fit to the central 98% of points so a few far wanderers do not shrink the map
    const q = (arr, f) => arr[Math.floor(f * (arr.length - 1))];
    const xs = all.map((p) => p[0]).sort((a, b) => a - b), ys = all.map((p) => p[1]).sort((a, b) => a - b);
    const vb = SB.fit([[q(xs, .01), q(ys, .01)], [q(xs, .99), q(ys, .99)]].concat(cols.map((c) => [N[c].x, N[c].y])), 8, 1 / 1.08);
    const z = vb[2] / 130;
    const g = SB.map(host, M, { viewBox: vb.join(" "), r: 1.6 * z, fs: 4.2 * z, labels: true });
    g.svg.querySelectorAll(".node").forEach((c) => (c.style.opacity = .5));
    const links = el("g", {}, g.edges), tails = el("g", {}, g.under), birds = el("g", {}, g.over), used = el("g", {}, g.nodes);

    // precompute link events: consecutive distinct patches of one bird
    const events = [];
    F.birds.forEach((b) => {
      let last = -1;
      b.p.forEach((p) => {
        if (p[3] < 0 || p[3] === last) return;
        events.push({ h: p[2], a: last, b: p[3], c: b.c });
        last = p[3];
      });
    });
    events.sort((a, b) => a.h - b.h);

    $("flock-legend").innerHTML = cols.map((c) =>
      `<span><i style="--c:${SB.colonyColor(N[c].id)}"></i>${N[c].name}</span>`).join("") + `<span><i class="line" style="--c:var(--ink)"></i>link</span>`;

    const dots = F.birds.map((b) => {
      const col = SB.colonyColor(N[b.c].id);
      return {
        b, d: el("circle", { r: 1.9 * z, class: "bird", fill: col }, birds),
        t: el("polyline", { class: "tail", stroke: col, "stroke-width": 0.9 * z }, tails),
      };
    });
    const T = F.hours, t0 = new Date(F.t0.replace(" ", "T"));
    let now = 0, playing = false, last = 0, raf;

    function render() {
      // birds + 6 h tails
      for (const { b, d, t } of dots) {
        const p = b.p;
        if (now < p[0][2] || now > p[p.length - 1][2]) { d.style.display = "none"; t.setAttribute("points", ""); continue; }
        let i = 0; while (i < p.length - 1 && p[i + 1][2] <= now) i++;
        const a = p[i], c = p[Math.min(i + 1, p.length - 1)], f = c[2] > a[2] ? (now - a[2]) / (c[2] - a[2]) : 0;
        d.style.display = ""; d.setAttribute("cx", a[0] + (c[0] - a[0]) * f); d.setAttribute("cy", a[1] + (c[1] - a[1]) * f);
        let j = i; while (j > 0 && p[j - 1][2] > now - 6) j--;
        t.setAttribute("points", p.slice(j, i + 1).map((q) => q[0] + "," + q[1]).join(" "));
      }
      // links + patch usage up to now
      const L = new Map(), U = new Map();
      for (const e of events) {
        if (e.h > now) break;
        if (!U.has(e.b)) U.set(e.b, new Set()); U.get(e.b).add(e.c);
        if (e.a < 0) continue;
        const k = Math.min(e.a, e.b) + "-" + Math.max(e.a, e.b);
        L.set(k, (L.get(k) || 0) + 1);
      }
      links.innerHTML = "";
      L.forEach((n, k) => {
        const [a, b] = k.split("-").map(Number);
        el("line", { x1: N[a].x, y1: N[a].y, x2: N[b].x, y2: N[b].y, class: "link", "stroke-width": (0.35 + 0.55 * Math.sqrt(n)) * z, opacity: Math.min(.75, .22 + n * .06) }, links);
      });
      used.innerHTML = "";
      let shared = 0;
      const per = new Map(cols.map((c) => [c, [0, 0]]));
      U.forEach((cs, p) => {
        const sh = cs.size > 1; shared += sh;
        cs.forEach((c) => { const v = per.get(c); v[0]++; v[1] += sh; });
        const n = N[p];
        if (sh) el("circle", { cx: n.x, cy: n.y, r: 3.6 * z, fill: "none", stroke: "var(--ink)", "stroke-width": .9 * z }, used);
        const arr = [...cs];
        arr.forEach((c, i) => el("path", { d: wedge(n.x, n.y, 2.4 * z, i / arr.length, (i + 1) / arr.length), fill: SB.colonyColor(N[c].id), stroke: "#fff", "stroke-width": .3 * z }, used));
      });
      $("fl-patches").textContent = U.size; $("fl-links").textContent = L.size; $("fl-shared").textContent = shared;
      const mx = Math.max(1, ...[...per.values()].map((v) => v[0]));
      $("flock-bars").innerHTML = cols.map((c) => {
        const [n, s] = per.get(c), col = SB.colonyColor(N[c].id);
        return `<div class="row"><span>${N[c].name}</span><span class="tr"><i style="width:${(s / mx) * 100}%;background:${col}"></i><i style="width:${((n - s) / mx) * 100}%;background:${col};opacity:.35"></i></span><span>${n}</span></div>`;
      }).join("") + `<p class="caption" style="text-align:left">Patches each colony's birds used so far; the solid part is shared with another colony.</p>`;
      const d = new Date(t0.getTime() + now * 3600e3);
      $("fl-time").textContent = d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + ", " + String(d.getHours()).padStart(2, "0") + ":00";
      $("fl-t").value = Math.round((now / T) * 1000);
    }
    function wedge(x, y, r, a0, a1) {
      if (a1 - a0 >= 1) return `M${x - r},${y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
      const p = (a) => [x + r * Math.sin(a * 2 * Math.PI), y - r * Math.cos(a * 2 * Math.PI)];
      const [x0, y0] = p(a0), [x1, y1] = p(a1);
      return `M${x},${y}L${x0},${y0}A${r},${r} 0 ${a1 - a0 > .5 ? 1 : 0},1 ${x1},${y1}Z`;
    }
    const btn = $("fl-play");
    const icon = (p) => (btn.innerHTML = p ? '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>' : '<svg viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z"/></svg>');
    function loop(ts) {
      if (!playing) return;
      const dt = last ? (ts - last) / 1000 : 0; last = ts;
      now = Math.min(T, now + dt * (T / 32)); // whole replay in ~32 s
      render();
      if (now >= T) { playing = false; icon(false); return; }
      raf = requestAnimationFrame(loop);
    }
    function play(on) {
      playing = on; icon(on); last = 0;
      btn.setAttribute("aria-label", on ? "Pause" : "Play");
      if (on) { if (now >= T) now = 0; raf = requestAnimationFrame(loop); } else cancelAnimationFrame(raf);
    }
    btn.addEventListener("click", () => play(!playing));
    $("fl-t").addEventListener("input", (e) => { play(false); now = (e.target.value / 1000) * T; render(); });
    render();
    SB.onView(host, () => { if (!SB.reduced) play(true); }, "-25%");
  });

  /* ── network: build step 3, explorer, calendar ────────────── */
  Promise.all([SB.load("map"), SB.load("network")]).then(([M, D]) => {
    const N = M.nodes;
    const patchPts = N.map((n) => [n.x, n.y]);
    const drawFlat = (layer, z, scale = 1) => {
      const mx = Math.max(...D.flat.map((e) => e[2]));
      D.flat.forEach(([a, b, n]) => el("line", { x1: N[a].x, y1: N[a].y, x2: N[b].x, y2: N[b].y, stroke: "var(--ink)", "stroke-width": (.2 + 1.2 * n / mx) * z * scale, opacity: .03 + .45 * Math.sqrt(n / mx) }, layer));
    };

    // step 3 thumbnail
    const bh = $("build-net");
    if (bh) {
      const vb = SB.fit(patchPts, 6, 464 / 975);
      const g = SB.map(bh, M, { viewBox: vb.join(" "), r: 2 });
      drawFlat(g.edges, vb[2] / 140);
    }

    const host = $("explore-map"); if (!host) return;
    const vb = SB.fit(patchPts, 8, 1 / 1.25);
    const z = vb[2] / 140;
    const g = SB.map(host, M, { viewBox: vb.join(" "), r: 1.8 * z });
    g.svg.querySelectorAll(".colony").forEach((c) => c.setAttribute("transform", ""));

    // calendar: rows = years, cols = months present in data
    const years = [...new Set(D.months.map((m) => +m.slice(0, 4)))];
    const y0 = years[0], y1 = years[years.length - 1];
    const mons = [...new Set(D.months.map((m) => +m.slice(5)))].sort((a, b) => a - b);
    const cw = 44, ch = 18, lx = 40, ty = 18;
    const W = lx + mons.length * cw, H = ty + (y1 - y0 + 1) * ch;
    const cal = el("svg", { viewBox: `0 0 ${W} ${H}` }, $("calendar"));
    const MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    mons.forEach((m, j) => { const t = el("text", { x: lx + j * cw + cw / 2, y: 12, "text-anchor": "middle" }, cal); t.textContent = MN[m - 1]; });
    const idx = new Map(D.months.map((m, i) => [m, i]));
    const mxE = Math.max(...D.edges_per_month);
    const ramp = (t) => { // #fbe9d6 → #f0b77d → #d9822b → #8f4a10
      const s = [[251, 233, 214], [240, 183, 125], [217, 130, 43], [143, 74, 16]];
      const u = Math.min(.999, t) * 3, i = Math.floor(u), f = u - i;
      return `rgb(${s[i].map((v, k) => Math.round(v + (s[i + 1][k] - v) * f))})`;
    };
    const cells = [];
    for (let y = y0; y <= y1; y++) {
      const t = el("text", { x: lx - 6, y: ty + (y - y0) * ch + ch / 2 + 4, "text-anchor": "end" }, cal); t.textContent = y;
      mons.forEach((m, j) => {
        const key = `${y}-${String(m).padStart(2, "0")}`, i = idx.get(key);
        const r = el("rect", { x: lx + j * cw, y: ty + (y - y0) * ch, width: cw, height: ch, rx: 3, class: i === undefined ? "empty" : "cell" }, cal);
        if (i === undefined) return;
        r.setAttribute("fill", ramp(Math.log1p(D.edges_per_month[i]) / Math.log1p(mxE)));
        r.addEventListener("mousemove", (ev) => tip.show(`<b>${SB.monthName(key)}</b>${SB.rows([["foraging edges", D.edges_per_month[i].toLocaleString()], ["site pairs", D.snaps[i].length / 2]])}`, ev));
        r.addEventListener("mouseleave", () => tip.hide());
        r.addEventListener("click", () => { stop(); show(i); });
        cells[i] = r;
      });
    }

    let cur = -1, timer = null;
    const allBtn = $("ex-all");
    function show(i) {
      cur = i; allBtn.setAttribute("aria-pressed", "false");
      cells.forEach((c, k) => c.classList.toggle("sel", k === i));
      g.edges.innerHTML = "";
      const s = D.snaps[i], op = Math.max(.12, Math.min(.6, 40 / (s.length / 2)));
      for (let k = 0; k < s.length; k += 2) {
        const a = N[s[k]], b = N[s[k + 1]];
        el("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: "edge", "stroke-width": .45 * z, opacity: op }, g.edges);
      }
      $("ex-label").textContent = SB.monthName(D.months[i]);
      $("ex-note").textContent = `${D.edges_per_month[i].toLocaleString()} foraging edges between ${s.length / 2} pairs of sites. Snapshot ${i + 1} of ${D.months.length}.`;
    }
    function showAll() {
      stop(); cur = -1; allBtn.setAttribute("aria-pressed", "true");
      cells.forEach((c) => c.classList.remove("sel"));
      g.edges.innerHTML = ""; drawFlat(g.edges, z, 1.6);
      $("ex-label").textContent = "2008–2025";
      $("ex-note").textContent = `All ${D.n_edges.toLocaleString()} edges flattened into ${D.flat.length.toLocaleString()} site pairs, darker where pairs recur in more months. Most of the network sits in the Irish and Celtic Seas, between the Welsh, Irish and Northern Irish colonies.`;
    }
    const pb = $("ex-play");
    function stop() { clearInterval(timer); timer = null; pb.innerHTML = '<svg viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z"/></svg>'; }
    pb.addEventListener("click", () => {
      if (timer) return stop();
      pb.innerHTML = '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>';
      timer = setInterval(() => show((cur + 1) % D.months.length), SB.reduced ? 1400 : 650);
    });
    allBtn.addEventListener("click", showAll);
    show(D.months.indexOf("2011-07"));
  });

  /* ── model chart (Table 2) ──────────────────────────────── */
  const MODELS = [
    ["Common neighbours", [.386, .828], [.500, .916], [.667, .879]],
    ["Gravity model", [.912, .834], [.867, .934], [.871, .859]],
    ["Single-layer GCN", [.768, .841], [.632, .938], [.819, .857]],
    ["Multiplex GCN", [.511, .843], [.465, .928], [.685, .868]],
    ["Temporal GNN", [.863, .851], [.738, .940], [.856, .850]],
    ["TM-GNN", [.922, .872], [.881, .939], [.882, .898]],
  ];
  (function modelChart() {
    const host = $("model-chart"); if (!host) return;
    const ctl = $("model-ctl");
    ctl.innerHTML = `<button aria-pressed="true" data-s="0">Unseen sites</button><button aria-pressed="false" data-s="1">Future months</button>`;
    const draw = (s) => {
      host.innerHTML = "";
      const W = 420, rowH = 26, H = MODELS.length * rowH + 30, x0 = 128, x1 = W - 40;
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, host);
      const lo = s ? .8 : .3, X = (v) => x0 + ((v - lo) / (1 - lo)) * (x1 - x0);
      [lo, (lo + 1) / 2, 1].forEach((v) => {
        el("line", { x1: X(v), x2: X(v), y1: 4, y2: H - 22, class: "grid" }, svg);
        const t = el("text", { x: X(v), y: H - 6, "text-anchor": "middle", class: "muted" }, svg); t.textContent = v.toFixed(2);
      });
      const best = Math.max(...MODELS.map((m) => m[1][s]));
      MODELS.forEach((m, i) => {
        const y = 6 + i * rowH, v = m[1][s], top = v === best;
        const t = el("text", { x: x0 - 8, y: y + 13, "text-anchor": "end" }, svg); t.textContent = m[0];
        if (top) t.setAttribute("font-weight", "bold");
        el("rect", { x: x0, y: y + 3, width: Math.max(2, X(v) - x0), height: 14, rx: 4, fill: top ? "var(--ink)" : "#b9c4d0" }, svg);
        const vt = el("text", { x: X(v) + 5, y: y + 14, class: top ? "" : "muted" }, svg); vt.textContent = v.toFixed(3);
      });
      const cap = el("text", { x: x0, y: H - 6, class: "muted", "text-anchor": "start", dx: -x0 + 4 }, svg);
      cap.textContent = "ROC-AUC";
    };
    ctl.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      ctl.querySelectorAll("button").forEach((o) => o.setAttribute("aria-pressed", o === b)); draw(+b.dataset.s);
    }));
    draw(0);
  })();

  /* ── resilience ─────────────────────────────────────────── */
  Promise.all([SB.load("map"), SB.load("resil")]).then(([M, R]) => {
    const N = M.nodes;
    const P = N.map((n, i) => ({ ...n, i })).filter((n) => !n.c).sort((a, b) => a.rank - b.rank);
    const maxEm = Math.max(...P.map((p) => p.em));
    const info = (p) => `<b>Patch ${p.id.split("_")[1]}</b>` + SB.rows([["rank", `${p.rank} of 75`], ["MFC change on removal", fmt(-p.imp, 2) + "%"], ["edge-months", p.em.toLocaleString()], ["inside an MPA", p.mpa ? "yes" : "no"]]);

    // Experiment 1 map + ranking (linked hover)
    const mh = $("exp1-map");
    if (mh) {
      const vb = SB.fit(P.map((p) => [p.x, p.y]), 8, 1 / 1.3);
      const z = vb[2] / 140;
      const g = SB.map(mh, M, { viewBox: vb.join(" "), nodes: false });
      SB.drawNodes(g.nodes, { nodes: N.filter((n) => n.c) }, { r: 1.8 * z });
      const marks = {}, dots = {};
      [...P].reverse().forEach((p) => {
        marks[p.i] = el("circle", { cx: p.x, cy: p.y, r: (1.1 + 3.6 * Math.sqrt(p.em / maxEm)) * z, fill: SB.divColor(p.imp), class: "pt" }, g.nodes);
      });
      P.slice(0, 3).forEach((p) => {
        const t = el("text", { x: p.x + 5 * z, y: p.y + 2.5 * z, class: "col-lab", "font-size": 7 * z, "stroke-width": 2 * z }, g.over); t.textContent = "#" + p.rank;
      });
      // ranking dot plot
      const W = 520, rowH = 6.2, top = 16, H = top + 75 * rowH + 34, x0 = 40, x1 = W - 70;
      const lo = -3, hi = 2.2, X = (v) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, $("exp1-rank"));
      [-3, -2, -1, 0, 1, 2].forEach((v) => {
        el("line", { x1: X(v), x2: X(v), y1: top - 6, y2: H - 30, class: v ? "grid" : "zero" }, svg);
        const t = el("text", { x: X(v), y: H - 16, "text-anchor": "middle", class: "muted" }, svg); t.textContent = (v > 0 ? "+" : "") + v + "%";
      });
      const xl = el("text", { x: (x0 + x1) / 2, y: H - 1, "text-anchor": "middle", class: "muted" }, svg); xl.textContent = "connectivity lost when the patch is removed (% of baseline MFC)";
      [1, 25, 50, 75].forEach((r) => { const t = el("text", { x: x0 - 8, y: top + (r - 1) * rowH + 4, "text-anchor": "end", class: "muted" }, svg); t.textContent = "#" + r; });
      P.forEach((p) => {
        const y = top + (p.rank - 1) * rowH;
        el("line", { x1: X(0), x2: X(p.imp), y1: y, y2: y, stroke: SB.divColor(p.imp), "stroke-width": 1.4, opacity: .6 }, svg);
        dots[p.i] = el("circle", { cx: X(p.imp), cy: y, r: 3.4, fill: SB.divColor(p.imp), stroke: "#fff", "stroke-width": 1, class: "dot" }, svg);
        if (p.rank <= 5) {
          const ly = top + 4 + (p.rank - 1) * 15;
          const t = el("text", { x: X(-2.9), y: ly + 4, "font-size": 11.5 }, svg); t.textContent = `#${p.rank}  patch ${p.id.split("_")[1]}`;
          const v = el("text", { x: X(-1.5), y: ly + 4, "font-size": 11.5, class: "muted" }, svg); v.textContent = p.imp.toFixed(2) + "%";
        }
      });
      const npos = P.filter((p) => p.imp > 0).length;
      const a = el("text", { x: X(0) - 10, y: top + 30 * rowH, "font-size": 11.5, "text-anchor": "end", fill: "var(--loss)" }, svg); a.textContent = `${npos} patches weaken the network when removed →`;
      const b = el("text", { x: X(0) + 10, y: top + 64 * rowH, "font-size": 11.5, fill: "var(--gain)" }, svg); b.textContent = `← ${75 - npos} raise predicted connectivity`;
      const hover = (i, on, ev) => {
        marks[i].classList.toggle("on", on); dots[i].classList.toggle("on", on);
        if (on) { marks[i].parentNode.appendChild(marks[i]); tip.show(info(P.find((p) => p.i === i)), ev); } else tip.hide();
      };
      Object.keys(marks).forEach((i) => {
        [marks[i], dots[i]].forEach((m) => {
          m.addEventListener("mousemove", (ev) => hover(+i, true, ev));
          m.addEventListener("mouseleave", () => hover(+i, false));
        });
      });
    }

    // Experiment 2 scatter
    (function () {
      const host = $("exp2"); if (!host) return;
      const W = 460, H = 300, x0 = 52, x1 = W - 14, y0 = 14, y1 = H - 42;
      const ps = R.exp2.map((e) => e.p), ds = R.exp2.map((e) => e.d);
      const pl = Math.min(...ps) - 1, ph = Math.max(...ps) + 1, dl = Math.min(0, Math.min(...ds)) - .002, dh = Math.max(...ds) * 1.1;
      const X = (v) => x0 + ((v - pl) / (ph - pl)) * (x1 - x0), Y = (v) => y1 - ((v - dl) / (dh - dl)) * (y1 - y0);
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, host);
      [0, .01, .02].forEach((v) => {
        el("line", { x1: x0, x2: x1, y1: Y(v), y2: Y(v), class: v ? "grid" : "zero" }, svg);
        const t = el("text", { x: x0 - 6, y: Y(v) + 4, "text-anchor": "end", class: "muted" }, svg); t.textContent = v.toFixed(2) + "%";
      });
      for (let v = Math.ceil(pl / 5) * 5; v <= ph; v += 5) {
        const t = el("text", { x: X(v), y: y1 + 16, "text-anchor": "middle", class: "muted" }, svg); t.textContent = v;
      }
      const xl = el("text", { x: (x0 + x1) / 2, y: H - 6, "text-anchor": "middle", class: "muted" }, svg); xl.textContent = "months the corridor is active (of 72)";
      const yl = el("text", { x: 12, y: (y0 + y1) / 2, "text-anchor": "middle", class: "muted", transform: `rotate(-90 12 ${(y0 + y1) / 2})` }, svg); yl.textContent = "MFC lost";
      const nm = (i) => N[i].name.replace("Patch ", "");
      R.exp2.forEach((e, k) => {
        const c = el("circle", { cx: X(e.p), cy: Y(e.d), r: 4.5, fill: e.d > 0 ? "var(--loss)" : "var(--gain)", opacity: .8, stroke: "#fff", "stroke-width": 1, class: "dot" }, svg);
        c.addEventListener("mousemove", (ev) => tip.show(`<b>Patch ${nm(e.i)} – patch ${nm(e.j)}</b>` + SB.rows([["active months", e.p], ["MFC lost", e.d.toFixed(4) + "%"]]), ev));
        c.addEventListener("mouseleave", () => tip.hide());
        if (k < 1) { const t = el("text", { x: X(e.p) + 7, y: Y(e.d) + 4, "font-size": 11 }, svg); t.textContent = `${nm(e.i)}–${nm(e.j)}`; }
      });
      const top = R.exp2.reduce((a, b) => (b.p > a.p ? b : a));
      const t = el("text", { x: X(top.p) - 7, y: Y(top.d) - 8, "font-size": 11, "text-anchor": "end" }, svg); t.textContent = `${nm(top.i)}–${nm(top.j)}, ${top.p} months`;
    })();

    // Experiment 3 lines (highlight one covariate)
    (function () {
      const host = $("exp3"); if (!host) return;
      const names = Object.keys(R.exp3), ctl = $("exp3-ctl");
      ctl.innerHTML = names.map((n, i) => `<button aria-pressed="${i === 4}" data-n="${n}">${n.replace(" (depth)", "").replace("Sea surface temperature", "SST").replace("Phytoplankton carbon", "Phyto. carbon")}</button>`).join("");
      const W = 460, H = 270, x0 = 46, x1 = W - 16, y0 = 12, y1 = H - 40;
      const X = (v) => x0 + ((v + 2) / 4) * (x1 - x0), Y = (v) => y1 - ((v + 1.2) / (4 + 1.2)) * (y1 - y0);
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}` }, host);
      [-1, 0, 1, 2, 3, 4].forEach((v) => {
        el("line", { x1: x0, x2: x1, y1: Y(v), y2: Y(v), class: v ? "grid" : "zero" }, svg);
        const t = el("text", { x: x0 - 6, y: Y(v) + 4, "text-anchor": "end", class: "muted" }, svg); t.textContent = (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + "%";
      });
      [-2, -1, 0, 1, 2].forEach((v) => { const t = el("text", { x: X(v), y: y1 + 16, "text-anchor": "middle", class: "muted" }, svg); t.textContent = (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + " SD"; });
      const xl = el("text", { x: (x0 + x1) / 2, y: H - 4, "text-anchor": "middle", class: "muted" }, svg); xl.textContent = "shift applied to every patch";
      const lines = {}, pts = {};
      names.forEach((n) => {
        const d = [...R.exp3[n]].sort((a, b) => a[0] - b[0]);
        lines[n] = el("polyline", { points: d.map(([s, v]) => X(s) + "," + Y(v)).join(" "), fill: "none", "stroke-width": 2, "stroke-linejoin": "round" }, svg);
        pts[n] = d.map(([s, v]) => {
          const c = el("circle", { cx: X(s), cy: Y(v), r: 4, class: "dot", stroke: "#fff", "stroke-width": 1 }, svg);
          c.addEventListener("mousemove", (ev) => tip.show(`<b>${n}</b>` + SB.rows([["shift", fmt(s, 0) + " SD"], ["MFC change", fmt(v, 2) + "%"]]), ev));
          c.addEventListener("mouseleave", () => tip.hide());
          return c;
        });
      });
      const lab = el("text", { x: X(2) - 4, y: Y(3.6) - 10, "text-anchor": "end", "font-size": 11 }, svg);
      const set = (sel) => {
        names.forEach((n) => {
          const on = n === sel;
          lines[n].setAttribute("stroke", on ? "var(--ink)" : "#c9ced4");
          pts[n].forEach((c) => { c.setAttribute("fill", on ? "var(--ink)" : "#c9ced4"); c.style.display = on ? "" : "none"; });
          if (on) svg.appendChild(lines[n]), pts[n].forEach((c) => svg.appendChild(c));
        });
        const d = Object.fromEntries(R.exp3[sel]);
        lab.textContent = `${fmt(d[1], 2)}% at +1 SD, ${fmt(d[-1], 2)}% at −1 SD`;
        svg.appendChild(lab);
        ctl.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.n === sel));
      };
      ctl.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => set(b.dataset.n)));
      set(names[4]);
    })();

    // MPA map
    (function () {
      const host = $("mpa-map"); if (!host) return;
      const vb = SB.fit(N.map((n) => [n.x, n.y]), 8, 1 / 1.2);
      const z = vb[2] / 240;
      const g = SB.map(host, M, { viewBox: vb.join(" "), mpa: true, nodes: false });
      const topG = el("g", {}, g.over);
      N.forEach((n) => {
        if (n.c) { el("path", { d: SB.tri(n.x, n.y, 3.4 * z), fill: n.mpa ? "#2f8f6b" : "#fff", stroke: n.mpa ? "#fff" : "var(--loss)", "stroke-width": 1 * z }, g.nodes); return; }
        const c = el("circle", { cx: n.x, cy: n.y, r: 2.2 * z, fill: n.mpa ? "#2f8f6b" : "#fff", stroke: n.mpa ? "#fff" : "var(--loss)", "stroke-width": .9 * z, style: "cursor:pointer" }, g.nodes);
        c.addEventListener("mousemove", (ev) => tip.show(info(P.find((p) => p.id === n.id)), ev));
        c.addEventListener("mouseleave", () => tip.hide());
      });
      const top10 = P.slice(0, 10);
      top10.forEach((p) => {
        el("circle", { cx: p.x, cy: p.y, r: 4.6 * z, fill: "none", stroke: "var(--ink)", "stroke-width": 1 * z }, topG);
        if (p.rank > 3) return;
        const t = el("text", { x: p.x + 5.5 * z, y: p.y + 3 * z, class: "col-lab", "font-size": 10 * z, "stroke-width": 2.6 * z }, topG); t.textContent = "#" + p.rank;
      });
      const out = top10.filter((p) => !p.mpa).length;
      $("top-note").textContent = `${out} of the 10 most critical patches from Experiment 1 lie outside every MPA. Ranking patches by connectivity rather than by how busy they are points to different places to protect.`;
      document.querySelectorAll("#protection [data-show]").forEach((b) => b.addEventListener("click", () => {
        const on = b.getAttribute("aria-pressed") !== "true";
        b.setAttribute("aria-pressed", on);
        (b.dataset.show === "mpa" ? g.mpa : topG).style.display = on ? "" : "none";
      }));
    })();
  });

  /* ── reveal + bibtex ────────────────────────────────────── */
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "-60px" });
  document.querySelectorAll(".reveal").forEach((r) => io.observe(r));
  document.querySelectorAll(".bib .copy").forEach((b) => b.addEventListener("click", () => {
    navigator.clipboard.writeText(b.parentNode.querySelector("code").textContent).then(() => { b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1500); });
  }));
})();
