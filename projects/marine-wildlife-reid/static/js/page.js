// Lazy video playback, scroll reveal, stepwise pipeline, BibTeX copy.
(function () {
  document.documentElement.classList.add("js");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Videos with data-src load only when near the viewport and pause when off-screen.
  const vids = document.querySelectorAll("video[data-src]");
  const vio = new IntersectionObserver((es) => {
    es.forEach((e) => {
      const v = e.target;
      if (e.isIntersecting) {
        if (!v.src) v.src = v.dataset.src;
        if (!reduce) v.play().catch(() => {});
      } else if (v.src) v.pause();
    });
  }, { rootMargin: "200px 0px" });
  vids.forEach((v) => {
    vio.observe(v);
    if (reduce) v.controls = true;
  });
  if (reduce) document.querySelectorAll("video[autoplay]").forEach((v) => { v.pause(); v.controls = true; });

  // Fade sections in.
  const targets = document.querySelectorAll(".section > *:not(.deco), .stats, .best > div, .ds");
  targets.forEach((el) => el.classList.add("reveal"));
  const rio = new IntersectionObserver((es) => {
    es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); rio.unobserve(e.target); } });
  }, { threshold: 0.12 });
  targets.forEach((el) => rio.observe(el));

  // Pipeline steps light up one after another.
  const pipe = document.querySelector(".pipeline");
  if (pipe) {
    const steps = [...pipe.children];
    if (reduce) steps.forEach((s) => s.classList.add("on"));
    else new IntersectionObserver((es, o) => {
      if (!es[0].isIntersecting) return;
      steps.forEach((s, i) => setTimeout(() => s.classList.add("on"), 180 * i));
      o.disconnect();
    }, { threshold: 0.6 }).observe(pipe);
  }

  // Architecture: cycle through the 120 pipelines, lighting one choice per stage.
  const arch = document.querySelector(".arch");
  if (arch) {
    const INS = [["rtdetr", "box", "RT-DETR box"], ["codetr", "box", "Co-DETR box"]];
    [["yolo11seg", "YOLO11-seg"], ["cascade_mrcnn", "Cascade Mask R-CNN"], ["mask2former", "Mask2Former"], ["sam3", "SAM 3"]]
      .forEach(([k, n]) => INS.push([k, "black", n + " mask, black fill"], [k, "mean", n + " mask, mean fill"]));
    const BBS = [["miewid", "MiewID"], ["megadescriptor", "MegaDescriptor-L"], ["transreid", "TransReID"], ["dinov3", "DINOv3"]];
    const OBJ = [["softmax", "softmax"], ["triplet", "triplet"], ["arcface", "ArcFace"]];
    const nEl = document.querySelector(".combo-n"), tEl = document.querySelector(".combo-t");
    let n = 0, timer = null;
    function light(n) {
      const i = Math.floor(n / 12), b = Math.floor(n / 3) % 4, l = n % 3;
      const [ik, crop, iname] = INS[i];
      arch.querySelectorAll(".lit").forEach((e) => e.classList.remove("lit"));
      arch.querySelectorAll(`[data-group="in"] [data-k="${ik}"], .st-crops [data-k="${crop}"], [data-group="bb"] [data-k="${BBS[b][0]}"], .objs [data-k="${OBJ[l][0]}"]`)
        .forEach((e) => e.classList.add("lit"));
      nEl.textContent = n + 1;
      tEl.textContent = `${iname} → ${BBS[b][1]} → ${OBJ[l][1]}`;
    }
    light(0);
    if (!reduce) {
      arch.classList.add("cycling");
      new IntersectionObserver((es) => {
        if (es[0].isIntersecting && !timer) timer = setInterval(() => { n = (n + 37) % 120; light(n); }, 1600);
        else if (!es[0].isIntersecting && timer) { clearInterval(timer); timer = null; }
      }, { threshold: 0.3 }).observe(arch);
    }
  }

  // Grad-CAM: tap a fish to flip it; the button flips them all.
  const cams = document.querySelector(".cams");
  if (cams) {
    cams.querySelectorAll(".cam").forEach((c) => c.addEventListener("click", () => c.classList.toggle("on")));
    const t = document.querySelector(".cam-toggle");
    t.addEventListener("click", () => {
      const on = cams.classList.toggle("all");
      cams.querySelectorAll(".cam.on").forEach((c) => c.classList.remove("on"));
      t.setAttribute("aria-pressed", on);
      t.textContent = on ? "Show input" : "Show Grad-CAM";
    });
  }

  // Copy BibTeX.
  const copy = document.querySelector(".bib .copy");
  if (copy) copy.addEventListener("click", () => {
    navigator.clipboard.writeText(document.querySelector(".bib code").textContent).then(() => {
      copy.textContent = "Copied";
      setTimeout(() => (copy.textContent = "Copy"), 1500);
    });
  });
})();
