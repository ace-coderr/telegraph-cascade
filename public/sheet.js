// SPDX-License-Identifier: Apache-2.0
// Bottom sheet for phones and portrait tablets: four snap points, drag with momentum, spring settle. At the lowest,
// "low", only the handle and the menu under it show, so the whole map can be used.
// The map above it stays interactive; the sheet height is published as --sheet-h for the timeline and map insets.
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// The handle's height at the lowest position (shell.css), and the sheet's top border.
const LOW_HEAD = 48 + 1;

export function createSheet(sheet, handle, { onSnap = () => {} } = {}) {
  const mq = matchMedia("(max-width: 899px)");
  // A phone on its side shows the panel beside the map, with no handle to bring it back.
  const side = matchMedia("(max-width: 899px) and (orientation: landscape) and (max-height: 520px)");
  const grip = handle.querySelector(".sheet-grip");
  const body = handle.parentElement;
  // On Simulate the smallest size still shows the what-if heading and its three cases whole, above the footer
  // (found by Kelly).
  const tall = () => sheet.closest("[data-route]")?.dataset.route === "detonate";
  const snaps = () => {
    const h = innerHeight;
    const low = (sheet.querySelector(".rail")?.offsetHeight || 60) + LOW_HEAD;
    return { low, peek: tall() ? Math.min(372, h * 0.56) : Math.min(300, h * 0.44), half: h * 0.62, full: h - 56 };
  };
  let current = "peek",
    height = 0,
    raf = 0,
    velocity = 0;
  const set = (h) => {
    height = h;
    sheet.style.setProperty("--h", `${Math.round(h)}px`);
    document.documentElement.style.setProperty("--sheet-h", `${Math.round(mq.matches ? h : 0)}px`);
  };
  const mark = (name) => {
    current = name;
    // What is about to be hidden cannot keep the keyboard, so the handle takes it.
    const held = document.activeElement;
    if (name === "low" && mq.matches && body.contains(held) && !handle.contains(held)) grip.focus({ preventScroll: true });
    sheet.dataset.snap = name;
    grip.setAttribute("aria-expanded", String(name !== "low"));
    grip.setAttribute("aria-label", name === "low" ? "Show panel" : "Resize panel");
  };
  // Taps and the Enter key go round: smallest, half, full and back to the smallest. From the lowest they bring it back.
  const next = () => (current === "low" ? "peek" : current === "peek" ? "half" : current === "half" ? "full" : "peek");
  function settle(name, v = 0) {
    cancelAnimationFrame(raf);
    mark(name);
    const target = snaps()[name];
    if (reduced()) return set(target), onSnap(name);
    // Critically damped spring, so the sheet never overshoots past a snap.
    let x = height,
      vel = v;
    const k = 260,
      c = 2 * Math.sqrt(k) * 0.92;
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const a = -k * (x - target) - c * vel;
      vel += a * dt;
      x += vel * dt;
      set(x);
      if (Math.abs(x - target) > 0.5 || Math.abs(vel) > 5) raf = requestAnimationFrame(step);
      else set(target), onSnap(name);
    };
    raf = requestAnimationFrame(step);
  }
  let start = null;
  handle.addEventListener("pointerdown", (e) => {
    if (!mq.matches || e.target.closest("button:not(.sheet-grip),a,input,select")) return;
    handle.setPointerCapture(e.pointerId);
    cancelAnimationFrame(raf);
    start = { y: e.clientY, h: height, t: performance.now(), last: e.clientY, lt: performance.now() };
    sheet.classList.add("dragging");
  });
  handle.addEventListener("pointermove", (e) => {
    if (!start) return;
    const s = snaps();
    const h = Math.max(s.low, Math.min(s.full + 20, start.h + (start.y - e.clientY)));
    const now = performance.now();
    velocity = ((start.last - e.clientY) / Math.max(1, now - start.lt)) * 1000;
    start.last = e.clientY;
    start.lt = now;
    set(h);
  });
  const release = () => {
    if (!start) return;
    sheet.classList.remove("dragging");
    const moved = Math.abs(start.h - height) > 6;
    start = null;
    const s = snaps();
    if (!moved) return settle(next());
    const projected = height + velocity * 0.18;
    const name = Object.entries(s).sort((a, b) => Math.abs(a[1] - projected) - Math.abs(b[1] - projected))[0][0];
    settle(name, velocity);
  };
  handle.addEventListener("pointerup", release);
  handle.addEventListener("pointercancel", release);
  // A press from the keyboard or a screen reader has no pointer behind it; a tap was already handled above.
  grip.addEventListener("click", (e) => mq.matches && e.detail === 0 && settle(next()));
  handle.addEventListener("keydown", (e) => {
    if (!mq.matches) return;
    const order = side.matches ? ["peek", "half", "full"] : ["low", "peek", "half", "full"];
    const i = order.indexOf(current);
    if (e.key === "ArrowUp") settle(order[Math.min(order.length - 1, i + 1)]);
    else if (e.key === "ArrowDown") settle(order[Math.max(0, i - 1)]);
    else return;
    e.preventDefault();
  });
  grip.setAttribute("aria-controls", "scroll");
  mark(current);
  const sync = () => {
    if (side.matches && current === "low") mark("peek");
    set(mq.matches ? snaps()[current] : 0);
  };
  mq.addEventListener("change", sync);
  addEventListener("resize", sync);
  sync();
  return {
    open: (name = "half") => mq.matches && settle(name),
    // Something the visitor asked for has arrived in the panel: bring it up if it is all the way down.
    raise: (name = "half") => mq.matches && current === "low" && settle(name),
    // The page changed, so the size it is at may have another height here.
    refit: () => mq.matches && !start && Math.round(snaps()[current]) !== Math.round(height) && settle(current),
    get snap() {
      return current;
    },
    get mobile() {
      return mq.matches;
    },
  };
}
