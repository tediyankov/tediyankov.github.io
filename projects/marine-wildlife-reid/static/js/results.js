// Interactive results: best-pipeline cards, heatmap, Pareto chart, per-backbone slope, metric breakdown.
// Data: static/data/results.json (from _build/build_data.py). os = (Rank-1 + mAP + OSPA) / 3.
(function () {
  const BACKBONES = [
    ["megadescriptor", "MegaDescriptor-L", "#1f6fb5"],
    ["miewid", "MiewID", "#e07b28"],
    ["transreid", "TransReID", "#2f9e7a"],
    ["dinov3", "DINOv3", "#a05fc6"],
  ];
  const LOSSES = [["softmax", "Softmax"], ["triplet", "Triplet"], ["arcface", "ArcFace"]];
  const INPUTS = [
    ["rtdetr", "RT-DETR", "box"], ["codetr", "Co-DETR", "box"],
    ["yolo11seg", "YOLO11-seg", "black"], ["yolo11seg_meanfill", "YOLO11-seg", "mean"],
    ["cascade_mrcnn", "Cascade Mask R-CNN", "black"], ["cascade_mrcnn_meanfill", "Cascade Mask R-CNN", "mean"],
    ["mask2former", "Mask2Former", "black"], ["mask2former_meanfill", "Mask2Former", "mean"],
    ["sam3", "SAM 3", "black"], ["sam3_meanfill", "SAM 3", "mean"],
  ];
  const DS = [["paper", "Lab + reef"], ["wild", "Wild"], ["background", "Controlled"]];
  const METRICS = ["rank1", "mAP", "OSPA", "os"];
  const METRIC_NAME = { os: "Composite", rank1: "Rank-1", mAP: "mAP", OSPA: "OSPA" };
  const bbName = Object.fromEntries(BACKBONES.map(([k, n]) => [k, n]));
  const bbCol = Object.fromEntries(BACKBONES.map(([k, , c]) => [k, c]));
  const lossName = Object.fromEntries(LOSSES);
  const isBox = (s) => s === "rtdetr" || s === "codetr";
  const inName = (k) => {
    const r = INPUTS.find((x) => x[0] === k);
    return r[2] === "box" ? `${r[1]} box` : `${r[1]} mask (${r[2]} fill)`;
  };
  const pipeName = (r) => `${inName(r.seg_method)} + ${bbName[r.backbone]} + ${lossName[r.loss].toLowerCase()}`;
  const f2 = (x) => x.toFixed(2);
  const f3 = (x) => x.toFixed(3);
  const fms = (ms) => (ms < 10 ? ms.toFixed(1) : Math.round(ms)) + " ms";
  const keyOf = (r) => `${r.seg_method}|${r.backbone}|${r.loss}`;

  // Sequential single-hue ramp (light -> site navy), fixed 0..1 domain.
  const STOPS = [[238, 243, 248], [111, 156, 204], [12, 36, 80]];
  function ramp(t) {
    t = Math.max(0, Math.min(1, t));
    const [a, b, u] = t < 0.5 ? [STOPS[0], STOPS[1], t / 0.5] : [STOPS[1], STOPS[2], (t - 0.5) / 0.5];
    return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(",")})`;
  }

  const tip = document.getElementById("tooltip");
  function showTip(e, html) {
    tip.innerHTML = html; tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = e.clientX + 14, y = e.clientY + 14;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14;
    if (y + h > innerHeight - 8) y = e.clientY - h - 14;
    tip.style.left = x + "px"; tip.style.top = y + "px";
  }
  const hideTip = () => (tip.hidden = true);
  function rowTip(r) {
    const sd = (k) => (r[k + "_std"] != null ? `± ${f3(r[k + "_std"])}` : "");
    let h = `<b>${pipeName(r)}</b><table>`;
    METRICS.slice().reverse().forEach((k) => (h += `<tr><td>${METRIC_NAME[k]}</td><td>${f3(r[k + "_mean"])}</td><td>${sd(k)}</td></tr>`));
    if (r.per) h += `<tr><td colspan="3" style="padding-top:.3rem">${DS.map(([d, n]) => `${n} ${f2(r.per[d])}`).join(" · ")}</td></tr>`;
    if (r.ms) h += `<tr><td>Latency</td><td>${fms(r.ms)}</td><td></td></tr>`;
    return h + "</table>";
  }
  function bindTips(root, sel, rows) {
    root.querySelectorAll(sel).forEach((el) => {
      el.addEventListener("mousemove", (e) => showTip(e, rowTip(rows[el.dataset.i])));
      el.addEventListener("mouseleave", hideTip);
    });
  }

  let DATA, ds = "paper", metric = "os";

  // Mean of three: average every metric over the pipelines all three datasets share.
  function buildMean() {
    const idx = DS.map(([d]) => Object.fromEntries(DATA[d].map((r) => [keyOf(r), r])));
    DATA.mean = DATA.paper.filter((r) => idx.every((m) => m[keyOf(r)])).map((r) => {
      const rs = idx.map((m) => m[keyOf(r)]);
      const o = { seg_method: r.seg_method, backbone: r.backbone, loss: r.loss, ms: r.ms, per: {} };
      METRICS.forEach((k) => (o[k + "_mean"] = rs.reduce((s, x) => s + x[k + "_mean"], 0) / 3));
      DS.forEach(([d], i) => (o.per[d] = rs[i].os_mean));
      return o;
    });
  }
  const top = (rows, k = "os_mean") => rows.reduce((m, r) => (r[k] > m[k] ? r : m));

  // ── best-pipeline cards ───────────────────────────────────
  function bestCards() {
    let h = "";
    [...DS, ["mean", "Mean of three"]].forEach(([d, n]) => {
      const b = top(DATA[d]);
      const sd = b.os_std != null ? `<small>± ${f3(b.os_std)}</small>` : "";
      h += `<div><span class="k">${n}</span><b>${f3(b.os_mean)}${sd}</b><span>${pipeName(b)}</span>${b.per ? `<span class="per">${DS.map(([d, n]) => `${n} ${f3(b.per[d])}`).join(" · ")}</span>` : ""}</div>`;
    });
    // Fastest pipeline within 0.03 of the best mean score.
    const m = DATA.mean, best = top(m);
    const fast = m.filter((r) => r.os_mean >= best.os_mean - 0.03).reduce((a, r) => (r.ms < a.ms ? r : a));
    h += `<div class="fast"><span class="k">Fastest near the top</span><b>${fms(fast.ms)}</b>
      <span>${pipeName(fast)}: ${f3(fast.os_mean)} mean of three, ${f3(fast.per.paper)} on lab + reef, ${Math.round(best.ms / fast.ms)}× faster than the best.</span></div>`;
    document.getElementById("best").innerHTML = h;
  }

  // ── heatmap ───────────────────────────────────────────────
  function heatmap() {
    const rows = DATA[ds];
    const map = Object.fromEntries(rows.map((r, i) => [keyOf(r), i]));
    const key = metric + "_mean";
    const best = top(rows, key);
    const el = document.getElementById("heatmap");
    let h = `<div></div>` + BACKBONES.map(([, n, c]) => `<div class="bb" style="--c:${c}">${n}</div>`).join("");
    h += `<div></div>` + BACKBONES.map(() => LOSSES.map(([, n]) => `<div class="hd">${n}</div>`).join("")).join("");
    INPUTS.forEach(([s, n, fill], ri) => {
      if (ri === 2) h += `<div class="gap"></div>`;
      h += `<div class="rl">${n} <i>${fill}</i></div>`;
      BACKBONES.forEach(([b]) => LOSSES.forEach(([l]) => {
        const i = map[`${s}|${b}|${l}`];
        if (i == null) { h += `<div class="cell na" title="Not run on this dataset">–</div>`; return; }
        const r = rows[i], v = r[key];
        h += `<div class="cell${r === best ? " best" : ""}" data-i="${i}" style="background:${ramp(v)};color:${v > 0.55 ? "#fff" : "#0c2450"}">${f2(v)}</div>`;
      }));
    });
    el.innerHTML = h;
    bindTips(el, ".cell[data-i]", rows);
  }

  // ── Pareto: score vs latency ──────────────────────────────
  function marker(loss, x, y, col, box, i) {
    const fill = box ? col : "#faf8f4", st = `fill="${fill}" stroke="${col}" stroke-width="1.6" data-i="${i}" class="pt"`;
    if (loss === "softmax") return `<circle cx="${x}" cy="${y}" r="4.6" ${st}/>`;
    if (loss === "triplet") return `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" rx="1.2" ${st}/>`;
    return `<path d="M${x},${y - 5.4} L${x + 5},${y + 3.6} L${x - 5},${y + 3.6} Z" ${st}/>`;
  }
  function pareto() {
    const rows = DATA[ds], key = metric + "_mean";
    const W = 900, H = 400, L = 54, R = 20, T = 16, B = 64;
    const lo = Math.log10(0.5), hi = Math.log10(150);
    const ys = rows.map((r) => r[key]);
    const y0 = Math.max(0, Math.floor((Math.min(...ys) - 0.02) * 10) / 10), y1 = Math.min(1, Math.ceil((Math.max(...ys) + 0.02) * 10) / 10);
    const x = (ms) => L + ((Math.log10(ms) - lo) / (hi - lo)) * (W - L - R);
    const y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${METRIC_NAME[metric]} against latency for every pipeline">`;
    for (let t = y0; t <= y1 + 1e-9; t += 0.1) {
      s += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="#e3e7ea"/>`;
      s += `<text x="${L - 8}" y="${y(t) + 4}" font-size="11" fill="#5c6b7a" text-anchor="end">${t.toFixed(1)}</text>`;
    }
    [1, 3, 10, 30, 100].forEach((t) => {
      s += `<line x1="${x(t)}" x2="${x(t)}" y1="${T}" y2="${H - B}" stroke="#eef0f2"/>`;
      s += `<text x="${x(t)}" y="${H - B + 16}" font-size="11" fill="#5c6b7a" text-anchor="middle">${t}</text>`;
    });
    s += `<text x="${(L + W - R) / 2}" y="${H - B + 34}" font-size="11.5" fill="#5c6b7a" text-anchor="middle">milliseconds per image (log scale)</text>`;
    s += `<text transform="translate(14 ${(T + H - B) / 2}) rotate(-90)" font-size="11.5" fill="#5c6b7a" text-anchor="middle">${METRIC_NAME[metric]}</text>`;
    // Frontier: best score available at or below each latency.
    const sorted = rows.filter((r) => r.ms).slice().sort((a, b) => a.ms - b.ms);
    let run = -1, pts = [];
    sorted.forEach((r) => { if (r[key] > run) { run = r[key]; pts.push(r); } });
    let d = "";
    pts.forEach((r, i) => { d += i ? ` H${x(r.ms)} V${y(r[key])}` : `M${x(r.ms)},${y(r[key])}`; });
    d += ` H${W - R}`;
    s += `<path d="${d}" fill="none" stroke="#0c2450" stroke-width="1.6" stroke-dasharray="4 3" opacity=".55"/>`;
    // Points: masks first, boxes on top.
    const order = rows.map((r, i) => i).sort((a, b) => isBox(rows[a].seg_method) - isBox(rows[b].seg_method));
    order.forEach((i) => { const r = rows[i]; if (r.ms) s += marker(r.loss, x(r.ms), y(r[key]), bbCol[r.backbone], isBox(r.seg_method), i); });
    // Legend.
    let lx = L, ly = H - 12;
    BACKBONES.forEach(([, n, c]) => { s += `<circle cx="${lx + 5}" cy="${ly - 4}" r="4.6" fill="${c}"/><text x="${lx + 14}" y="${ly}" font-size="11.5" fill="#0c2450">${n}</text>`; lx += n.length * 6.6 + 30; });
    lx += 14;
    LOSSES.forEach(([k, n]) => { s += marker(k, lx + 5, ly - 4, "#5c6b7a", true, "").replace('class="pt"', ""); s += `<text x="${lx + 14}" y="${ly}" font-size="11.5" fill="#0c2450">${n}</text>`; lx += n.length * 6.6 + 30; });
    lx += 14;
    s += `<circle cx="${lx + 5}" cy="${ly - 4}" r="4.6" fill="#5c6b7a"/><text x="${lx + 14}" y="${ly}" font-size="11.5" fill="#0c2450">box</text>`;
    s += `<circle cx="${lx + 50}" cy="${ly - 4}" r="4.6" fill="#faf8f4" stroke="#5c6b7a" stroke-width="1.6"/><text x="${lx + 59}" y="${ly}" font-size="11.5" fill="#0c2450">mask</text>`;
    s += "</svg>";
    const el = document.getElementById("pareto");
    el.innerHTML = s;
    bindTips(el, ".pt", rows);
  }

  // ── backbone means across datasets ────────────────────────
  function slope() {
    const W = 460, L = 40, R = 130, T = 16, B = 40, H = 300;
    const xs = DS.map((_, i) => L + 10 + i * ((W - L - R - 20) / 2));
    const y = (v) => T + (1 - v) * (H - T - B);
    const mean = (d, b) => { const a = DATA[d].filter((r) => r.backbone === b); return a.reduce((s, r) => s + r.os_mean, 0) / a.length; };
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mean composite score per backbone on each dataset">`;
    [0, 0.25, 0.5, 0.75, 1].forEach((t) => {
      s += `<line x1="${L}" x2="${W - R + 10}" y1="${y(t)}" y2="${y(t)}" stroke="#e3e7ea"/>`;
      s += `<text x="${L - 8}" y="${y(t) + 4}" font-size="11" fill="#5c6b7a" text-anchor="end">${t}</text>`;
    });
    DS.forEach(([, n], i) => (s += `<text x="${xs[i]}" y="${H - B + 20}" font-size="12" fill="#0c2450" text-anchor="middle">${n}</text>`));
    const ends = [];
    BACKBONES.forEach(([b, n, c]) => {
      const v = DS.map(([d]) => mean(d, b));
      s += `<polyline points="${v.map((u, i) => `${xs[i]},${y(u)}`).join(" ")}" fill="none" stroke="${c}" stroke-width="2"/>`;
      v.forEach((u, i) => (s += `<circle cx="${xs[i]}" cy="${y(u)}" r="5" fill="${c}" stroke="#faf8f4" stroke-width="2"><title>${n}, ${DS[i][1]}: ${f3(u)}</title></circle>`));
      ends.push([y(v[2]), n, v[2]]);
    });
    // Direct labels on the right, nudged apart.
    ends.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < ends.length; i++) if (ends[i][0] - ends[i - 1][0] < 15) ends[i][0] = ends[i - 1][0] + 15;
    ends.forEach(([yy, n, v]) => (s += `<text x="${xs[2] + 12}" y="${yy + 4}" font-size="12" fill="#0c2450">${n} <tspan fill="#5c6b7a">${f2(v)}</tspan></text>`));
    document.getElementById("slope").innerHTML = s + "</svg>";
  }

  // ── metric breakdown ──────────────────────────────────────
  function breakdown() {
    const rows = DATA[ds];
    const W = 460, L = 130, R = 85, T = 10, BH = 9, G = 3, GH = 3 * (BH + G) + 16;
    const H = T + GH * BACKBONES.length + 20;
    const x = (v) => L + v * (W - L - R);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Rank-1, mAP and OSPA of the best box pipeline per backbone">`;
    BACKBONES.forEach(([b, n, c], i) => {
      const best = top(rows.filter((r) => r.backbone === b && isBox(r.seg_method)));
      const y0 = T + GH * i;
      s += `<text x="${L - 12}" y="${y0 + 13}" font-size="13" fill="#0c2450" text-anchor="end">${n}</text>`;
      s += `<text x="${L - 12}" y="${y0 + 27}" font-size="10.5" fill="#5c6b7a" text-anchor="end">${INPUTS.find((r) => r[0] === best.seg_method)[1]}, ${lossName[best.loss].toLowerCase()}</text>`;
      [["rank1", "Rank-1"], ["mAP", "mAP"], ["OSPA", "OSPA"]].forEach(([k, lab], j) => {
        const v = best[k + "_mean"], y = y0 + j * (BH + G);
        const w = Math.max(5, x(v) - L);
        s += `<path d="M${L},${y} h${w - 4} a4,4 0 0 1 4,4 v${BH - 8} a4,4 0 0 1 -4,4 h${-(w - 4)} z" fill="${c}" opacity="${[1, 0.72, 0.45][j]}"><title>${n} ${lab}: ${f3(v)}</title></path>`;
        s += `<text x="${L + w + 5}" y="${y + BH - 1}" font-size="10.5" fill="#0c2450">${lab} ${f2(v)}</text>`;
      });
    });
    s += `<line x1="${L}" x2="${L}" y1="${T - 4}" y2="${H - 14}" stroke="#c9cfd6"/></svg>`;
    document.getElementById("breakdown").innerHTML = s;
  }

  const draw = () => { heatmap(); pareto(); breakdown(); };

  document.querySelectorAll(".chart-controls [data-ds]").forEach((b) => b.addEventListener("click", () => {
    ds = b.dataset.ds;
    document.querySelectorAll(".chart-controls [data-ds]").forEach((o) => o.setAttribute("aria-selected", o === b));
    draw();
  }));
  document.querySelectorAll(".chart-controls [data-metric]").forEach((b) => b.addEventListener("click", () => {
    metric = b.dataset.metric;
    document.querySelectorAll(".chart-controls [data-metric]").forEach((o) => o.classList.toggle("is-on", o === b));
    heatmap(); pareto();
  }));

  fetch("static/data/results.json").then((r) => r.json()).then((d) => {
    DATA = d; buildMean(); bestCards(); slope(); draw();
  });
})();
