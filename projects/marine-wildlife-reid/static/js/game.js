// "Same fish?" matching game. Everything lives in memory for this page view: nothing is stored or sent.
// rounds.json: [{t: "near"|"reid", q: query image, c: [candidates], a: index of the same fish}]
// For "near" rounds, c[1] is a different triggerfish from the same video frame as the query.
(function () {
  const root = document.querySelector(".game");
  if (!root) return;
  const base = root.dataset.rounds.replace(/[^/]+$/, "");
  const N = 8;
  const $ = (s) => root.querySelector(s);
  let rounds = [], i = 0, score = 0;

  const shuffle = (a) => {
    for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; }
    return a;
  };

  function show() {
    const r = rounds[i];
    $(".game-round").textContent = `Round ${i + 1} of ${rounds.length}`;
    $(".game-score").textContent = `Score ${score}`;
    $(".game-query img").src = base + r.q;
    $(".game-msg").textContent = "Which one is the same fish?";
    $(".game-next").hidden = true;
    const box = $(".game-cands");
    box.innerHTML = "";
    shuffle(r.c.map((src, k) => ({ src, k }))).forEach(({ src, k }) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.k = k;
      b.innerHTML = `<img src="${base + src}" alt="Candidate fish" />`;
      b.addEventListener("click", () => pick(b, r));
      box.appendChild(b);
    });
  }

  function pick(btn, r) {
    const ok = +btn.dataset.k === r.a;
    if (ok) score++;
    $(".game-cands").querySelectorAll("button").forEach((b) => {
      const k = +b.dataset.k;
      b.disabled = true;
      if (k === r.a) { b.classList.add("right"); tag(b, "same fish"); }
      else if (b === btn) b.classList.add("wrong");
      else b.classList.add("dim");
      if (r.t === "near" && k === 1) tag(b, "was right next to it");
    });
    $(".game-score").textContent = `Score ${score}`;
    $(".game-msg").textContent = ok ? "Correct." : "Not this time.";
    const next = $(".game-next");
    next.textContent = i + 1 < rounds.length ? "Next" : "See score";
    next.hidden = false;
    next.focus({ preventScroll: true });
  }

  function tag(b, text) {
    const s = document.createElement("span");
    s.className = "tag";
    s.textContent = text;
    b.appendChild(s);
  }

  function end() {
    $(".game-round").textContent = "Done";
    $(".game-query img").removeAttribute("src");
    $(".game-cands").innerHTML = "";
    $(".game-msg").textContent = `You matched ${score} of ${rounds.length}. On the wild data, our best pipeline ranks the right fish first 86% of the time.`;
    const next = $(".game-next");
    next.textContent = "Play again";
    next.hidden = false;
  }

  $(".game-next").addEventListener("click", () => {
    if (i + 1 < rounds.length) { i++; show(); }
    else if ($(".game-round").textContent === "Done") start();
    else end();
  });

  let pool = [];
  function start() {
    // Mostly "near" rounds, topped up with reid-dataset rounds.
    const near = shuffle(pool.filter((r) => r.t === "near"));
    const reid = shuffle(pool.filter((r) => r.t !== "near"));
    rounds = shuffle([...near.slice(0, 5), ...reid].slice(0, N));
    i = 0; score = 0;
    show();
  }

  fetch(root.dataset.rounds).then((r) => r.json()).then((d) => { pool = d; start(); })
    .catch(() => { $(".game-msg").textContent = "The game could not load."; });
})();
