/* "Where will she forage next?" — replay a real trip, guess the next foraging patch, compare with the network.
   Rounds come from static/data/game.json (_build/build_data.py): pts = [x, y, site] every 15 min,
   stop = index where the question is asked, s = current patch, t = true next patch, opts = 4 candidates,
   out = how often other tracked trips moved from s to each patch, guess = the network's pick among opts. */
(function () {
  const $ = (id) => document.getElementById(id);
  const host = $("game-map");
  if (!host) return;
  const L = ["A", "B", "C", "D"];

  Promise.all([SB.load("map"), SB.load("game")]).then(([M, R]) => {
    let r = 0, you = 0, net = 0, results = [], g, anim, busy = false;
    const N = M.nodes;
    const km = (a, b) => Math.round(Math.hypot(N[a].x - N[b].x, N[a].y - N[b].y) * SB.KM);
    const pname = (i) => N[i].name.replace("Patch", "patch");

    function dots() {
      $("round-dots").innerHTML = R.map((_, i) =>
        `<i class="${i < results.length ? (results[i] ? "ok" : "no") : i === r ? "cur" : ""}"></i>`).join("");
      $("round-n").textContent = `Round ${r + 1} of ${R.length}`;
    }

    function animate(pts, from, to, ms, path, done) {
      cancelAnimationFrame(anim);
      const bird = g.bird, start = performance.now();
      const step = (now) => {
        const k = SB.reduced ? 1 : Math.min(1, (now - start) / ms);
        const upto = Math.round(from + (to - from) * k);
        path.setAttribute("d", "M" + pts.slice(from, upto + 1).map((p) => p[0] + "," + p[1]).join("L"));
        const p = pts[upto];
        bird.setAttribute("cx", p[0]); bird.setAttribute("cy", p[1]);
        // foraging fixes appear as the bird passes them
        while (g.fi <= upto) { const q = pts[g.fi++]; if (q[2] >= 0) SB.el("circle", { cx: q[0], cy: q[1], r: 2.4 * g.z, class: "forage" }, g.fx); }
        if (k < 1) anim = requestAnimationFrame(step); else done && done();
      };
      anim = requestAnimationFrame(step);
    }

    function startRound() {
      busy = true;
      const q = R[r], col = N[q.col];
      dots();
      $("game-next").hidden = true; $("game-replay").hidden = true;
      $("feedback").textContent = "";
      $("prompt").innerHTML = `A bird from <em>${col.name}</em>, ${q.year}. Watch her trip…`;
      $("choices").innerHTML = "";

      const ptsXY = q.pts.map((p) => [p[0], p[1]]).concat(q.opts.map((o) => [N[o].x, N[o].y]), [[col.x, col.y]]);
      const vb = SB.fit(ptsXY, 14, 1, 70);
      const z = vb[2] / 220;
      g = SB.map(host, M, { viewBox: vb.join(" "), r: 2.6 * z, labels: true });
      g.fx = SB.el("g", {}, g.under);
      g.mem = SB.el("g", {}, g.under);
      g.past = SB.el("path", { class: "trail" }, g.under);
      g.future = SB.el("path", { class: "trail future" }, g.under);
      g.opts = SB.el("g", {}, g.over);
      g.bird = SB.el("circle", { r: 2.8, class: "bird-dot" }, g.over);
      g.fi = 0; g.z = z;
      // scale text/markers with zoom so they read the same at any zoom
      g.bird.setAttribute("r", 4.5 * z);

      const ms = Math.min(4200, 900 + q.stop * 22);
      animate(q.pts, 0, q.stop, ms, g.past, () => ask(q, z));
    }

    function ask(q, z) {
      const here = N[q.s];
      SB.el("circle", { cx: here.x, cy: here.y, r: 8 * z, class: "here" }, g.under);
      $("prompt").innerHTML = `She has just finished feeding at <em>${pname(q.s)}</em>. Where does she feed next?`;
      q.opts.forEach((o, i) => {
        const n = N[o];
        const a = SB.el("g", { class: "opt", "data-o": o, tabindex: -1 }, g.opts);
        SB.el("circle", { cx: n.x, cy: n.y, r: 8.5 * z, class: "ring" }, a);
        const t = SB.el("text", { x: n.x, y: n.y + 0.3 * z }, a);
        t.setAttribute("font-size", 11 * z);
        t.textContent = L[i];
        a.addEventListener("click", () => pick(q, o, z));
      });
      $("choices").innerHTML = q.opts.map((o, i) =>
        `<button data-o="${o}"><b>${L[i]}</b><span>${pname(o)}<small>${km(q.s, o)} km away</small></span></button>`).join("");
      $("choices").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => pick(q, +b.dataset.o, z)));
      busy = false;
    }

    function pick(q, o, z) {
      if (busy) return;
      busy = true;
      const ok = o === q.t, nok = q.guess === q.t;
      you += ok; net += nok; results.push(ok);
      $("score-you").textContent = you; $("score-net").textContent = net;

      // network memory: where other birds went from here
      const here = N[q.s], out = Object.entries(q.out), max = Math.max(...out.map((e) => e[1]));
      out.forEach(([t, n]) => {
        const b = N[+t];
        SB.el("line", { x1: here.x, y1: here.y, x2: b.x, y2: b.y, class: "memory", "stroke-width": (0.7 + 3.6 * Math.sqrt(n / max)) * z }, g.mem);
      });

      $("choices").querySelectorAll("button").forEach((b) => {
        const v = +b.dataset.o;
        b.disabled = true;
        if (v === q.t) b.classList.add("right"); else if (v === o) b.classList.add("wrong");
        if (v === q.guess) b.insertAdjacentHTML("beforeend", `<span class="net">network's pick</span>`);
      });
      g.opts.querySelectorAll(".opt").forEach((a) => {
        const v = +a.dataset.o;
        if (v === q.t) a.classList.add("right"); else if (v === o) a.classList.add("wrong");
      });

      const nT = q.out[q.t] || 0, total = out.reduce((s, e) => s + e[1], 0);
      const li = L[q.opts.indexOf(q.t)], gi = L[q.opts.indexOf(q.guess)];
      $("feedback").innerHTML =
        (ok ? "<b>Right.</b> " : "<b>Not this time.</b> ") +
        `She went to ${li}. Orange lines show where other birds went from ${pname(q.s)}: ` +
        (nT ? `${nT} of the ${total} moves shown went to ${li}` : `none of the ${total} moves shown went to ${li}`) +
        (nok ? `, and the network picked it.` : `. The network picked ${gi}, the more common move.`);

      // reveal the rest of the trip
      const from = q.stop;
      animate(q.pts, from, q.pts.length - 1, Math.min(2500, 500 + (q.pts.length - from) * 30), g.future, () => {
        busy = false;
        if (r < R.length - 1) { $("game-next").hidden = false; $("game-next").textContent = "Next round"; }
        else finish();
        $("game-replay").hidden = false;
        dots();
      });
    }

    function finish() {
      $("game-next").hidden = false; $("game-next").textContent = "Play again";
      const msg = you > net ? "You beat the network." : you === net ? "A draw with the network." : "The network wins this time.";
      $("prompt").innerHTML = `<div class="final"><p><b>${msg}</b> You ${you} of ${R.length}, the network ${net} of ${R.length}.</p>
        <p>Across 935 possible rounds, the network's bet on the most common move was right 54% of the time, about twice what
        picking at random gives. Shearwaters from the same and different colonies keep reusing the same links between patches.
        That shared structure is what the graph models below learn from.</p></div>`;
    }

    $("game-next").addEventListener("click", () => {
      if (r >= R.length - 1) { r = 0; you = net = 0; results = []; $("score-you").textContent = 0; $("score-net").textContent = 0; }
      else r++;
      startRound();
    });
    $("game-replay").addEventListener("click", () => {
      const q = R[r];
      g.fx.innerHTML = ""; g.fi = 0;
      g.past.setAttribute("d", ""); g.future.setAttribute("d", "");
      animate(q.pts, 0, q.stop, 2200, g.past, () => animate(q.pts, q.stop, q.pts.length - 1, 1400, g.future));
    });

    SB.onView(host, startRound, "0px");
  });
})();
