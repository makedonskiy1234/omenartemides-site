// Footer year follows the visitor's clock, so it never needs editing.
document.querySelectorAll("[data-year]").forEach(el => { el.textContent = new Date().getFullYear(); });

(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // photographs can't be saved with right-click or dragged out of the page
  const isPhoto = (t) => t && (t.tagName === "IMG" || (t.closest && t.closest(".open, .m-tile, .lb, .w-card, .c-img")));
  document.addEventListener("contextmenu", (e) => { if (isPhoto(e.target)) e.preventDefault(); });
  document.addEventListener("dragstart", (e) => { if (e.target.tagName === "IMG") e.preventDefault(); });

  // =====================================================================
  // Start page: moving mosaic.
  // Watches live in two "watch columns" that move in step, half a cycle apart.
  // Each watch column holds one watch per cycle, and a cycle is a little shorter
  // than screen + one watch, so every column always shows a watch:
  // 2 watches on screen at any moment (briefly 3 while one leaves and the next enters).
  // =====================================================================
  const mosaic = document.querySelector(".mosaic");
  const mData = document.getElementById("mosaic-data");
  if (mosaic && mData) {
    const data = JSON.parse(mData.textContent);
    const srcset = (p) => p.widths.map((w) => `${p.src}-${w}.webp ${w}w`).join(", ");
    const tile = (p, colW, height) => {
      const t = document.createElement("span");
      t.className = "m-tile";
      t.style.height = height.toFixed(1) + "px";
      const im = new Image();
      im.decoding = "async";
      im.loading = "eager";
      im.sizes = Math.ceil(colW) + "px";
      im.srcset = srcset(p);
      im.alt = "";
      t.appendChild(im);
      return t;
    };

    let built = "";
    const build = () => {
      const W = innerWidth, H = innerHeight;
      const ncol = W >= 1000 && W > H ? 4 : W >= 640 ? 3 : 2;   // portrait tablets: 3 columns, there are not enough photos to fill 4 tall ones
      const key = `${ncol}:${Math.round(W / 50)}:${Math.round(H / 50)}`;
      if (key === built) return;
      built = key;
      mosaic.innerHTML = "";

      const g = Math.max(6, Math.min(12, W * 0.008));
      mosaic.style.setProperty("--g", g + "px");
      const colW = (W - g * (ncol + 1)) / ncol;
      const watchCols = ncol === 4 ? [1, 3] : ncol === 3 ? [0, 2] : [0, 1];
      const th = colW * 1.25;                       // watch tile, 4:5
      const L = H + th - 0.1 * H;                   // one cycle per watch column
      let m = Math.max(1, Math.round((L - th - g) / (colW * 1.1 + g)));
      let vh = (L - th - g - m * g) / m;            // filler height so the cycle is exactly L
      while (vh < colW * 0.55 && m > 1) { m--; vh = (L - th - g - m * g) / m; }
      const watches = data.watch.length ? data.watch : data.view;
      const phone = ncol === 2;
      const speed = (H / 38) * (phone ? 0.7 : 0.8); // px per second: a calm drift, slowest on phones
      // Each column gets its own share of the landscape photos, so the same picture
      // never shows in two columns at once. Plain columns need more photos, so they are dealt first.
      const order = [...Array(ncol).keys()].sort((a, b) => watchCols.includes(a) - watchCols.includes(b));
      const pools = Array.from({ length: ncol }, () => []);
      data.view.forEach((p, i) => pools[order[i % ncol]].push(p));
      // a plain column must be taller than the screen, or its loop brings a photo back while it is still visible:
      // top it up from columns that can spare a photo (watch columns only need a couple per cycle)
      const colLen = (pl) => pl.reduce((s, p) => s + colW * p.h / p.w + g, 0);
      const need = H + colW * 1.6 + g;
      const spare = (c, pl) => watchCols.includes(c) ? pl.length > m + 2
        : pl.length > 1 && colLen(pl.slice(0, -1)) >= need;
      order.filter((c) => !watchCols.includes(c)).forEach((c) => {
        while (colLen(pools[c]) < need) {
          const d = [...Array(ncol).keys()].filter((x) => x !== c && spare(x, pools[x]))
            .sort((x, y) => pools[y].length - pools[x].length)[0];
          if (d === undefined) break;
          pools[c].push(pools[d].pop());
        }
      });
      pools.forEach((pl, c) => { if (!pl.length) pl.push(data.view[c % data.view.length]); });
      const cursor = new Array(ncol).fill(0);
      const nextView = (c) => pools[c][cursor[c]++ % pools[c].length];

      for (let c = 0; c < ncol; c++) {
        const col = document.createElement("div");
        col.className = "m-col";
        const run = document.createElement("div");
        run.className = "m-run";
        const isWatch = watchCols.includes(c);
        const seq = [];                             // [photo, height]
        if (isWatch) {
          const w0 = watchCols.indexOf(c);
          // the two watch columns share the watches out between them (no watch on screen twice),
          // and each column runs enough cycles to use its watches and photos a whole number of times
          let wp = watches.filter((_, i) => i % 2 === w0);
          if (!wp.length) wp = watches;
          let kc = 1;
          while ((kc % wp.length || (kc * m) % pools[c].length) && kc < 40) kc++;
          for (let k = 0; k < kc; k++) {
            seq.push([wp[k % wp.length], th]);
            for (let i = 0; i < m; i++) seq.push([nextView(c), vh]);
          }
        } else {
          let len = 0;
          // whole rounds of this column's photos, so the loop never shows one twice in a row
          do {
            pools[c].forEach((p) => { const h = colW * p.h / p.w; seq.push([p, h]); len += h + g; });
          } while (len < H * 1.6);
        }
        const len = seq.reduce((s, [, h]) => s + h + g, 0);
        for (let r = 0; r < 2; r++) seq.forEach(([p, h]) => run.appendChild(tile(p, colW, h)));   // twice: seamless loop
        run.style.setProperty("--len", len + "px");
        const sp = isWatch ? speed : speed * (c === 0 ? 0.85 : 1.15);
        run.style.setProperty("--dur", (len / sp).toFixed(2) + "s");
        // phones: the two columns travel in opposite directions (left down, right up)
        run.style.setProperty("--anim", phone ? (c === 0 ? "m-down" : "m-up") : isWatch ? "m-up" : "m-down");
        if (isWatch && watchCols.indexOf(c) === 1) run.style.setProperty("--delay", (-(L / 2) / sp).toFixed(2) + "s");
        if (reduced) run.style.animation = "none";
        col.appendChild(run);
        mosaic.appendChild(col);
      }
    };
    build();
    let rt;
    addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(build, 250); });

  }

  // =====================================================================
  // Galleries: minute track + full-screen viewer
  // =====================================================================
  const dataEl = document.getElementById("photos");
  if (!dataEl) return;
  const photos = JSON.parse(dataEl.textContent);
  const units = [...document.querySelectorAll(".unit")].sort((a, b) => a.dataset.u - b.dataset.u);
  const pageTrack = document.querySelector(".page-track .track");
  const lb = document.querySelector(".lb");
  const lbImg = lb.querySelector(".lb-img");
  const lbCap = lb.querySelector(".lb-cap");
  const lbTrack = lb.querySelector(".track");

  const setTrack = (track, i) => {
    track.querySelector(".track-now").textContent = i + 1;
    track.querySelectorAll(".tick").forEach((t, n) => {
      if (n === i) {
        t.setAttribute("aria-current", "true");
        const box = t.parentElement;
        if (t.offsetLeft < box.scrollLeft || t.offsetLeft > box.scrollLeft + box.clientWidth - 20)
          box.scrollLeft = t.offsetLeft - box.clientWidth / 2;
      } else t.removeAttribute("aria-current");
    });
  };

  // which unit is nearest the middle of the screen
  const visible = new Set();
  const pick = () => {
    let best = null, bestD = Infinity;
    const mid = innerHeight / 2;
    visible.forEach((el) => {
      const r = el.getBoundingClientRect();
      const d = Math.abs(r.top + r.height / 2 - mid);
      if (d < bestD) { bestD = d; best = el; }
    });
    if (best) setTrack(pageTrack, +best.dataset.u);
  };
  const io = new IntersectionObserver((es) => {
    es.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)));
    pick();
  }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
  units.forEach((el) => io.observe(el));
  addEventListener("scroll", () => requestAnimationFrame(pick), { passive: true });
  setTrack(pageTrack, 0);
  pageTrack.addEventListener("click", (e) => {
    const t = e.target.closest(".tick");
    if (t) units[+t.dataset.i].scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
  });

  let at = 0, busy = false;
  const srcset = (p) => p.widths.map((w) => `${p.src}-${w}.webp ${w}w`).join(", ");
  // the viewer shows a photo no wider than the screen and no taller than the screen minus the bars
  const lbSizes = (p) => `min(100vw, calc((100vh - 9rem) * ${(p.w / p.h).toFixed(3)}))`;
  const preload = (i) => {
    const p = photos[(i + photos.length) % photos.length];
    const im = new Image(); im.sizes = lbSizes(p); im.srcset = srcset(p);
  };
  const thumbOf = (i) => document.querySelector(`.open[data-p="${i}"] img`);

  // show photo i; start from the already-loaded thumbnail, swap to the sharp version when it arrives
  const show = (i) => {
    at = (i + photos.length) % photos.length;
    const p = photos[at];
    const t = thumbOf(at);
    lbImg.removeAttribute("srcset");
    lbImg.src = (t && t.currentSrc) || `${p.src}-${p.widths[0]}.webp`;
    lbImg.width = p.w; lbImg.height = p.h;
    lbImg.alt = p.c || `Photograph ${at + 1} of ${photos.length}`;
    lbCap.textContent = p.c || "";
    setTrack(lbTrack, at);
    const hi = new Image();
    hi.sizes = lbSizes(p); hi.srcset = srcset(p);
    const want = at;
    hi.onload = () => { if (want === at) { lbImg.sizes = hi.sizes; lbImg.srcset = hi.srcset; } };
    preload(at + 1); preload(at - 1);
  };

  const EASE = "cubic-bezier(.22,.7,.18,1)";
  // keyframe that puts the viewer image exactly over a thumbnail: the thumbnail shows a cropped
  // (object-fit: cover, sometimes zoomed) window of the photo, so match the whole photo's on-screen
  // rectangle with transform and cut it down to that window with clip-path
  const fromThumb = (t) => {
    const box = (t.closest(".open") || t).getBoundingClientRect(), R = t.getBoundingClientRect(), r1 = lbImg.getBoundingClientRect();
    if (!box.width || !R.width || !r1.width) return null;
    const a = (t.naturalWidth && t.naturalHeight) ? t.naturalWidth / t.naturalHeight : r1.width / r1.height;
    const pos = getComputedStyle(t).objectPosition.split(" ").map((v) => (v.endsWith("%") ? parseFloat(v) / 100 : .5));
    let cw = R.width, ch = R.height, cl = R.left, ct = R.top;
    if (a > R.width / R.height) { cw = R.height * a; cl = R.left + (R.width - cw) * pos[0]; }
    else { ch = R.width / a; ct = R.top + (R.height - ch) * (pos[1] ?? .5); }
    const vl = Math.max(box.left, R.left), vt = Math.max(box.top, R.top);
    const vr = Math.min(box.right, R.right), vb = Math.min(box.bottom, R.bottom);
    const sc = cw / r1.width;
    const dx = cl + cw / 2 - (r1.left + r1.width / 2), dy = ct + ch / 2 - (r1.top + r1.height / 2);
    const k = (v) => `${Math.max(0, v / sc).toFixed(2)}px`;
    return {
      transform: `translate(${dx}px, ${dy}px) scale(${sc})`,
      clipPath: `inset(${k(vt - ct)} ${k(cl + cw - vr)} ${k(ct + ch - vb)} ${k(vl - cl)})`,
    };
  };
  const FULL = { transform: "none", clipPath: "inset(0px 0px 0px 0px)" };
  const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };

  const CTRL = ".lb-cap, .lb-close, .lb-btn";
  const open = (i) => {
    if (busy) return;
    show(i);
    lb.showModal();
    if (reduced) return;
    const t = thumbOf(at);
    const tr = t && inView(t) ? fromThumb(t) : null;
    lb.animate([{ backgroundColor: "transparent" }, { backgroundColor: getComputedStyle(lb).backgroundColor }], { duration: 450, easing: "ease-out" });
    lb.querySelectorAll(CTRL).forEach((el) =>
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350, delay: 250, easing: "ease-out", fill: "backwards" }));
    if (tr) {
      if (t) t.style.visibility = "hidden";
      lbImg.animate([tr, FULL], { duration: 550, easing: EASE })
        .finished.then(() => { if (t) t.style.visibility = ""; });
    } else {
      lbImg.animate([{ opacity: 0, transform: "scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 450, easing: EASE });
    }
  };

  const resetDrag = () => {
    lbImg.style.transform = "";
    lb.style.backgroundColor = "";
    lb.querySelectorAll(CTRL).forEach((el) => (el.style.opacity = ""));
  };

  const close = (from) => {
    if (busy || !lb.open) return;
    const start = from || FULL;
    const t = thumbOf(at);
    if (t && !inView(t)) t.closest(".open").scrollIntoView({ block: "center" });
    const fades = [];
    const done = () => {
      busy = false;
      lb.close();
      resetDrag();
      fades.forEach((a) => a.cancel());
      if (t) { t.style.visibility = ""; t.closest(".open").focus({ preventScroll: true }); }
    };
    if (reduced) return done();
    busy = true;
    lbImg.style.transform = "";   // measure the photo where it rests; the animation below starts from where the finger left it
    const tr = t ? fromThumb(t) : null;
    // keep everything faded out until the dialog is closed: cancelling these early
    // made the caption and the black backdrop flash back in mid-flight
    lb.querySelectorAll(CTRL).forEach((el) =>
      fades.push(el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 200, fill: "forwards" })));
    fades.push(lb.animate([{ backgroundColor: getComputedStyle(lb).backgroundColor }, { backgroundColor: "transparent" }], { duration: 450, easing: "ease-in", fill: "forwards" }));
    const anim = tr
      ? lbImg.animate([start, tr], { duration: 480, easing: EASE, fill: "forwards" })
      : lbImg.animate([{ opacity: 1, transform: start.transform }, { opacity: 0, transform: "scale(.96)" }], { duration: 350, easing: "ease-in", fill: "forwards" });
    if (tr && t) setTimeout(() => (t.style.visibility = "hidden"), 0);
    anim.finished.then(() => { anim.cancel(); done(); });
  };

  // slide to the next / previous photo: the current one leaves to the side, the new one comes in from the other
  const slide = (dir, fromX = 0) => {
    if (busy) return;
    if (reduced) { resetDrag(); return show(at + dir); }
    busy = true;
    // a copy of the current photo leaves to the side while the next one comes in right behind it, like a strip of film
    lbImg.style.transform = "";
    const r = lbImg.getBoundingClientRect();
    const ghost = lbImg.cloneNode();
    Object.assign(ghost.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`,
      height: `${r.height}px`, maxWidth: "none", maxHeight: "none", margin: "0", zIndex: "1", pointerEvents: "none" });
    lb.appendChild(ghost);
    const gap = innerWidth;
    const opts = { duration: 420, easing: EASE, fill: "forwards" };
    ghost.animate([{ transform: `translateX(${fromX}px)` }, { transform: `translateX(${fromX - dir * gap}px)` }], opts)
      .finished.then(() => ghost.remove());
    show(at + dir);
    lbCap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 120, easing: "ease-out", fill: "backwards" });
    lbImg.animate([{ transform: `translateX(${fromX + dir * gap}px)` }, { transform: "none" }], { duration: 420, easing: EASE })
      .finished.then(() => (busy = false), () => (busy = false));
  };

  document.querySelectorAll(".open").forEach((b) => b.addEventListener("click", () => open(+b.dataset.p)));
  let dragged = false;
  lbImg.addEventListener("click", () => { if (!dragged) close(); });                // click the photo to close
  lb.addEventListener("click", (e) => { if (e.target === lb && !dragged) close(); }); // or the empty space around it
  lb.querySelector(".lb-prev").addEventListener("click", () => slide(-1));
  lb.querySelector(".lb-next").addEventListener("click", () => slide(1));
  lb.querySelector(".lb-close").addEventListener("click", () => close());
  lbTrack.addEventListener("click", (e) => {
    const t = e.target.closest(".tick");
    if (t) show(+t.dataset.i);
  });
  lb.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  lb.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") slide(1);
    else if (e.key === "ArrowLeft") slide(-1);
  });

  // touch: the photo follows the finger; sideways changes the photo, downwards closes the viewer
  let sx = null, sy = 0, dx = 0, dy = 0, mode = null;
  const pull = (k) => Math.min(Math.max(k, 0) / (innerHeight * 0.6), 1);   // 0..1 how far it was pulled down
  lb.addEventListener("touchstart", (e) => {
    dragged = false;
    if (busy || e.touches.length > 1) { sx = null; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; dx = dy = 0; mode = null;
  }, { passive: true });
  lb.addEventListener("touchmove", (e) => {
    if (sx === null) return;
    if (e.touches.length > 1) { sx = null; resetDrag(); return; }
    dx = e.touches[0].clientX - sx; dy = e.touches[0].clientY - sy;
    if (!mode) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      mode = Math.abs(dx) > Math.abs(dy) ? "x" : dy > 0 ? "y" : "none";
      dragged = mode !== "none";
    }
    if (mode === "none") return;
    e.preventDefault();
    if (mode === "x") {
      lbImg.style.transform = `translateX(${dx}px)`;
    } else {
      const k = pull(dy);
      lbImg.style.transform = `translate(${dx * 0.5}px, ${Math.max(dy, 0)}px) scale(${1 - k * 0.3})`;
      lb.style.backgroundColor = `color-mix(in srgb, var(--bg) ${Math.round((1 - k) * 100)}%, transparent)`;
      lb.querySelectorAll(CTRL).forEach((el) => (el.style.opacity = String(Math.max(0, 1 - k * 3))));
    }
  }, { passive: false });
  lb.addEventListener("touchend", () => {
    if (sx === null || !mode || mode === "none") { sx = null; return; }
    sx = null;
    const cur = lbImg.style.transform;
    if (mode === "x") {
      if (Math.abs(dx) > 60) slide(dx < 0 ? 1 : -1, dx);
      else { lbImg.style.transform = ""; lbImg.animate([{ transform: cur }, { transform: "none" }], { duration: 300, easing: EASE }); }
    } else {
      if (dy > 90) close({ transform: cur, clipPath: "inset(0px 0px 0px 0px)" });
      else {
        resetDrag();
        lbImg.animate([{ transform: cur }, { transform: "none" }], { duration: 300, easing: EASE });
      }
    }
    setTimeout(() => (dragged = false), 50);
  });
  lb.addEventListener("touchcancel", () => { sx = null; resetDrag(); });
})();
