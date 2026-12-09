// Coastal water quality page: reveal, compare slider, target tabs, charts, prediction viewer, BibTeX copy.
// All numbers are copied from the executed tutorial notebook (test year 2022 unless noted).
(function () {
  document.documentElement.classList.add("js");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const NS = "http://www.w3.org/2000/svg";
  const svg = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };

  const TARGETS = {
    chl: {
      name: "Chlorophyll-a", img: "chl", bar: "greens", range: ["0.1", "30 mg m⁻³"],
      text: "The pigment every phytoplankton cell carries, so a direct measure of algal biomass. Taken from the gap-filled daily product and modelled on a log scale.",
      v: "Gap-filled", c: "A cloud-free daily product, so every pixel has a value every day.",
    },
    ndci: {
      name: "NDCI-like index", img: "ndci", bar: "ylbr", range: ["−1", "0"],
      text: "A normalised difference of red and green reflectance, built to track pigment the way the Normalised Difference Chlorophyll Index does with bands this product lacks.",
      v: "ρ = 0.21", c: "Agreement with the true NDCI from Sentinel-3 OLCI. Only a loose proxy, and the tutorial says so.",
    },
    turb: {
      name: "Turbidity proxy", img: "turb", bar: "browns", range: ["low", "high"],
      text: "The ratio of red to blue reflectance, which rises with suspended sediment. It traces river plumes and resuspension near the coast.",
      v: "r = 0.91", c: "Agreement with the independent diffuse attenuation product (KD490). A trustworthy proxy.",
    },
  };

  // ── reveal on scroll ──
  const targets = $$(".section > *:not(.deco), .stats, .findings > div, .models > article");
  targets.forEach((el) => el.classList.add("reveal"));
  const rio = new IntersectionObserver((es) => {
    es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); rio.unobserve(e.target); } });
  }, { threshold: 0.12 });
  targets.forEach((el) => rio.observe(el));

  // ── pipeline steps ──
  const pipe = $(".pipeline");
  if (pipe) {
    const steps = [...pipe.children];
    if (reduce) steps.forEach((s) => s.classList.add("on"));
    else new IntersectionObserver((es, o) => {
      if (!es[0].isIntersecting) return;
      steps.forEach((s, i) => setTimeout(() => s.classList.add("on"), 200 * i));
      o.disconnect();
    }, { threshold: 0.6 }).observe(pipe);
  }

  // ── tabs helper ──
  function tabs(root, attr, fn) {
    const bs = $$(`button[data-${attr}]`, root);
    bs.forEach((b) => b.addEventListener("click", () => {
      bs.forEach((x) => x.setAttribute("aria-selected", x === b));
      fn(b.dataset[attr]);
    }));
  }

  // ── compare slider ──
  const cmp = $(".compare");
  if (cmp) {
    const r = $("input", cmp);
    r.addEventListener("input", () => cmp.style.setProperty("--pos", r.value + "%"));
  }

  // ── targets ──
  const tv = $(".targets");
  if (tv) {
    const cbar = document.createElement("div");
    cbar.className = "cbar";
    $(".target-text", tv).appendChild(cbar);
    const show = (k) => {
      const t = TARGETS[k];
      $("#target-img").src = `static/images/maps/${t.img}.webp`;
      $("#target-img").alt = `${t.name} map of the Northern Adriatic, 15 April 2020`;
      $("#target-h").textContent = t.name;
      $("#target-p").textContent = t.text;
      $("#target-v").textContent = t.v;
      $("#target-c").textContent = t.c;
      cbar.innerHTML = `<span>${t.range[0]}</span><i class="${t.bar}"></i><span>${t.range[1]}</span>`;
    };
    tabs(tv, "t", show);
    show("chl");
  }

  // ── CNN patch glyph ──
  const patch = $(".patch");
  if (patch) {
    const g9 = $(".g9", patch), g1 = $(".g1", patch), s = 6.2;
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
      const c = i === 4 && j === 4;
      svg("rect", { x: 30 + j * s, y: 3 + i * s, width: s, height: s, fill: c ? "#0c2450" : `hsl(${205 - Math.hypot(i - 4, j - 4) * 8} 55% ${62 + Math.hypot(i - 4, j - 4) * 4}%)` }, g9);
    }
    svg("rect", { x: 152, y: 3 + 4 * s, width: s, height: s, fill: "#0c2450" }, g1);
  }

  // ── circularity demo ──
  const CIRC = { phys: [0.513, 0.344, 0.426], rrs: [0.990, 0.997, 0.999] };
  const circ = $(".circ");
  if (circ) {
    const box = $("#circ");
    const names = ["Chlorophyll-a", "NDCI-like", "Turbidity"], cols = ["#2f8f6b", "#9a8a2a", "#a3692a"];
    const rows = names.map((n, i) => {
      const d = document.createElement("div");
      d.className = "cb";
      d.innerHTML = `<span>${n}</span><div class="track"><div class="fill" style="background:${cols[i]};width:0"></div></div><span class="v"></span>`;
      box.appendChild(d);
      return d;
    });
    const cap = $("#circ-cap");
    const show = (k) => {
      circ.classList.toggle("is-rrs", k === "rrs");
      rows.forEach((d, i) => {
        $(".fill", d).style.width = CIRC[k][i] * 100 + "%";
        $(".v", d).textContent = CIRC[k][i].toFixed(2);
      });
      cap.textContent = k === "phys"
        ? "Validation R² of a random forest from sea temperature, season and location: honest, moderate skill."
        : "The same model fed the reflectance bands the targets are computed from: near-perfect R², because it only has to redo the arithmetic.";
    };
    tabs(circ, "in", show);
    new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { show("phys"); o.disconnect(); } }, { threshold: 0.4 }).observe(circ);
  }

  // ── leaderboard ──
  // [name, family, {target: [r2, rmse, pod, csi]}]
  const MODELS = [
    ["Training mean", "base", { chl: [-0.201, 0.467, 0, 0], ndci: [-0.044, 0.067, 0, 0], turb: [-0.127, 0.329, 0, 0] }],
    ["Pixel mean", "base", { chl: [0.284, 0.360, 0.933, 0.451], ndci: [0.210, 0.058, 0.634, 0.381], turb: [0.264, 0.266, 0.818, 0.455] }],
    ["Pixel monthly climatology", "base", { chl: [0.504, 0.300, 0.919, 0.505], ndci: [0.345, 0.053, 0.700, 0.450], turb: [0.413, 0.237, 0.880, 0.516] }],
    ["Pixel daily climatology (±15 d)", "base", { chl: [0.506, 0.300, 0.928, 0.512], ndci: [0.339, 0.053, 0.710, 0.448], turb: [0.408, 0.238, 0.885, 0.510] }],
    ["RF (lat, lon)", "base", { chl: [0.342, 0.346, 0.897, 0.462], ndci: [0.195, 0.059, 0.625, 0.375], turb: [0.255, 0.267, 0.813, 0.450] }],
    ["RF (lat, lon, season)", "base", { chl: [0.488, 0.305, 0.914, 0.503], ndci: [0.337, 0.053, 0.677, 0.441], turb: [0.400, 0.240, 0.871, 0.520] }],
    ["Random forest", "tree", { chl: [0.509, 0.299, 0.900, 0.515], ndci: [0.347, 0.053, 0.663, 0.442], turb: [0.421, 0.236, 0.851, 0.521] }],
    ["Gradient boosting", "tree", { chl: [0.494, 0.303, 0.903, 0.508], ndci: [0.354, 0.053, 0.668, 0.435], turb: [0.417, 0.237, 0.852, 0.510] }],
    ["CNN 1×1", "cnn", { chl: [0.421, 0.324, 0.883, 0.462], ndci: [0.242, 0.057, 0.632, 0.384], turb: [0.320, 0.255, 0.838, 0.465] }],
    ["CNN 9×9", "cnn", { chl: [0.448, 0.317, 0.901, 0.490], ndci: [0.273, 0.056, 0.683, 0.407], turb: [0.378, 0.244, 0.857, 0.493] }],
  ];
  const FAM = { base: ["Baselines", "#c08a3e"], tree: ["Tree ensembles", "#2f8f6b"], cnn: ["CNN", "#3f6fb5"] };
  const MI = { r2: 0, rmse: 1, pod: 2, csi: 3 };
  const MLAB = { r2: "R²", csi: "Bloom CSI", pod: "Bloom detection rate" };
  const tip = $("#tooltip");
  const showTip = (ev, html) => {
    tip.innerHTML = html; tip.hidden = false;
    const w = tip.offsetWidth, x = ev.clientX + 14;
    tip.style.left = (x + w > innerWidth - 8 ? ev.clientX - w - 14 : x) + "px";
    tip.style.top = ev.clientY + 14 + "px";
  };
  const hideTip = () => (tip.hidden = true);

  const lb = $("#leaderboard");
  let lbT = "chl", lbM = "r2";
  function leaderboard() {
    lb.innerHTML = "";
    const W = 760, L = 215, R = 50, rowH = 24, gap = 14;
    const famOrder = ["base", "tree", "cnn"];
    const rows = [];
    famOrder.forEach((f) => MODELS.filter((m) => m[1] === f).forEach((m) => rows.push(m)));
    const vals = rows.map((m) => m[2][lbT][MI[lbM]]);
    const lo = lbM === "r2" ? Math.min(-0.25, ...vals) : 0, hi = lbM === "r2" ? 0.6 : 1;
    const x = (v) => L + ((v - lo) / (hi - lo)) * (W - L - R);
    const H = rows.length * rowH + gap * 2 + 64;
    const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${MLAB[lbM]} of every model for ${TARGETS[lbT].name}` }, lb);
    // grid
    const step = lbM === "r2" ? 0.1 : 0.2;
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) {
      svg("line", { x1: x(v), x2: x(v), y1: 6, y2: H - 50, class: Math.abs(v) < 1e-9 ? "axis" : "grid" }, s);
      svg("text", { x: x(v), y: H - 34, "text-anchor": "middle", class: "muted" }, s).textContent = v.toFixed(1);
    }
    // best baseline reference
    const bestBase = Math.max(...MODELS.filter((m) => m[1] === "base").map((m) => m[2][lbT][MI[lbM]]));
    let y = 10, prev = null;
    rows.forEach((m) => {
      if (prev && prev !== m[1]) y += gap;
      prev = m[1];
      const v = m[2][lbT][MI[lbM]], col = FAM[m[1]][1];
      svg("text", { x: L - 10, y: y + rowH / 2 + 4, "text-anchor": "end" }, s).textContent = m[0];
      const x0 = x(Math.min(0, v)), x1 = x(Math.max(0, v));
      const b = svg("rect", { x: x0, y: y + 3, width: Math.max(1, x1 - x0), height: rowH - 6, rx: 3, fill: col, class: "bar" }, s);
      svg("text", { x: x1 + 5, y: y + rowH / 2 + 4, class: "muted" }, s).textContent = v.toFixed(3);
      const d = m[2][lbT];
      b.addEventListener("mousemove", (ev) => showTip(ev, `<b>${m[0]}</b><table><tr><td>R²</td><td>${d[0].toFixed(3)}</td></tr><tr><td>RMSE</td><td>${d[1].toFixed(3)}</td></tr><tr><td>Bloom CSI</td><td>${d[3].toFixed(3)}</td></tr><tr><td>Bloom detection</td><td>${d[2].toFixed(3)}</td></tr></table>`));
      b.addEventListener("mouseleave", hideTip);
      y += rowH;
    });
    svg("line", { x1: x(bestBase), x2: x(bestBase), y1: 4, y2: y + 4, class: "ref" }, s);
    // legend
    const lg = svg("g", { transform: `translate(${L}, ${H - 2})` }, s);
    let lx = 0;
    famOrder.forEach((f) => {
      svg("rect", { x: lx + 160, y: -11, width: 10, height: 10, rx: 2, fill: FAM[f][1] }, lg);
      const t = svg("text", { x: lx + 175, y: -2, class: "muted" }, lg);
      t.textContent = FAM[f][0];
      lx += FAM[f][0].length * 6.5 + 32;
    });
  }
  if (lb) {
    const ctl = $("#lb-target");
    tabs(ctl, "t", (t) => { lbT = t; leaderboard(); });
    $$("button[data-m]", ctl).forEach((b) => b.addEventListener("click", () => {
      $$("button[data-m]", ctl).forEach((x) => x.classList.toggle("is-on", x === b));
      lbM = b.dataset.m; leaderboard();
    }));
    leaderboard();
  }

  // ── spatial CV ──
  const SP = [["Chlorophyll-a", 0.509, 0.405], ["NDCI-like", 0.346, 0.079], ["Turbidity", 0.419, 0.268]];
  const sp = $("#spatial");
  if (sp) {
    const W = 460, H = 270, L = 34, B = 40, T = 26, top = 0.6;
    const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "R² on random versus unseen locations" }, sp);
    const y = (v) => T + (1 - v / top) * (H - T - B);
    for (let v = 0; v <= top + 1e-9; v += 0.2) {
      svg("line", { x1: L, x2: W, y1: y(v), y2: y(v), class: v === 0 ? "axis" : "grid" }, s);
      svg("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end", class: "muted" }, s).textContent = v.toFixed(1);
    }
    const gw = (W - L) / 3, bw = 40;
    SP.forEach(([n, a, b], i) => {
      const cx = L + gw * i + gw / 2;
      [[a, "#c08a3e", "Random pixels"], [b, "#2f6fa8", "Unseen blocks"]].forEach(([v, c, lab], k) => {
        const x0 = cx - bw - 2 + k * (bw + 4);
        const r = svg("rect", { x: x0, y: y(v), width: bw, height: y(0) - y(v), rx: 3, fill: c, class: "bar" }, s);
        svg("text", { x: x0 + bw / 2, y: y(v) - 5, "text-anchor": "middle" }, s).textContent = v.toFixed(2);
        r.addEventListener("mousemove", (ev) => showTip(ev, `<b>${n}</b>${lab}: R² ${v.toFixed(3)}<br>Lost on unseen blocks: ${(a - b).toFixed(3)}`));
        r.addEventListener("mouseleave", hideTip);
      });
      svg("text", { x: cx, y: H - B + 18, "text-anchor": "middle" }, s).textContent = n;
    });
    const lg = svg("g", { transform: `translate(${L + 8}, 10)` }, s);
    [["#c08a3e", "Random pixels"], ["#2f6fa8", "Unseen blocks"]].forEach(([c, t], k) => {
      svg("rect", { x: k * 120, y: -9, width: 10, height: 10, rx: 2, fill: c }, lg);
      svg("text", { x: k * 120 + 15, y: 0, class: "muted" }, lg).textContent = t;
    });
  }

  // ── prediction viewer ──
  const PRED = { clim: "Monthly climatology", rf: "Random forest", gb: "Gradient boosting", cnn: "CNN 9×9" };
  const pc = $("#pred-ctl");
  if (pc) {
    Object.keys(PRED).forEach((k) => { const i = new Image(); i.src = `static/images/maps/pred_${k}.webp`; });
    const img = $("#pred-img");
    tabs(pc, "p", (k) => {
      img.style.opacity = 0;
      setTimeout(() => {
        img.src = `static/images/maps/pred_${k}.webp`;
        img.alt = `${PRED[k]} prediction of chlorophyll-a`;
        $("#pred-cap").textContent = PRED[k];
        img.style.opacity = 1;
      }, reduce ? 0 : 180);
    });
  }

  // ── copy BibTeX ──
  const copy = $(".bib .copy");
  if (copy) copy.addEventListener("click", () => {
    navigator.clipboard.writeText($(".bib code").textContent).then(() => {
      copy.textContent = "Copied";
      setTimeout(() => (copy.textContent = "Copy"), 1500);
    });
  });
})();
