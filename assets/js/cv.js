// CV page: sticky jump links that highlight the current section,
// and a gentle fade-in for entries as they scroll into view.
(() => {
  // Keep the jump links just below the sticky top bar, whatever its height
  const header = document.querySelector("header");
  const setHeaderHeight = () =>
    document.documentElement.style.setProperty("--header-h", header.offsetHeight + "px");
  setHeaderHeight();
  window.addEventListener("resize", setHeaderHeight);

  // Small organisation logos: data-logo="ox.ac.uk" (website) or a local image path
  document.querySelectorAll(".cv-entry[data-logo]").forEach(entry => {
    const v = entry.dataset.logo.trim();
    const isPath = /\.(png|jpe?g|svg|webp|gif)$/i.test(v) || v.includes("/");
    const img = document.createElement("img");
    img.className = "cv-logo";
    img.alt = "";
    img.loading = "lazy";
    img.src = isPath ? v : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(v)}&sz=64`;
    img.onerror = () => { img.remove(); entry.classList.remove("has-logo"); };
    entry.classList.add("has-logo");
    entry.prepend(img);
  });

  // Highlight the jump link for the section currently on screen
  const links = [...document.querySelectorAll(".cv-jump a")];
  const sections = links
    .map(a => document.querySelector(a.getAttribute("href")))
    .filter(Boolean);

  const markActive = () => {
    const offset = header.offsetHeight + 120;
    let current = sections[0];
    for (const s of sections) {
      if (s.getBoundingClientRect().top - offset <= 0) current = s;
    }
    // At the very bottom, the last section is the active one
    if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) {
      current = sections[sections.length - 1];
    }
    links.forEach(a => a.classList.toggle("active", a.getAttribute("href") === "#" + current.id));
  };
  window.addEventListener("scroll", markActive, { passive: true });
  markActive();

  // Fade entries in as they appear
  if (!("IntersectionObserver" in window)) return;
  document.documentElement.classList.add("js-reveal");
  const items = document.querySelectorAll(
    ".cv-section h2, .cv-entry, .cv-awards li, .cv-works li, .chips"
  );
  items.forEach(el => el.classList.add("reveal"));
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add("in");
        io.unobserve(e.target);
      }
    });
  }, { rootMargin: "0px 0px -8% 0px" });
  items.forEach(el => io.observe(el));
})();
