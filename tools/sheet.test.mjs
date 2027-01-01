// SPDX-License-Identifier: Apache-2.0
// The phone panel's sizes, on a stand-in page: the handle, the keyboard and what may keep the focus.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createSheet } from "../public/sheet.js";

function page({ narrow = true, sideways = false } = {}) {
  const el = () => {
    const on = {};
    const attrs = {};
    return {
      attrs, dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {} }, offsetHeight: 60,
      addEventListener: (t, f) => (on[t] = f),
      fire: (t, e = {}) => on[t]?.({ preventDefault() {}, ...e }),
      setAttribute: (k, v) => (attrs[k] = v),
      setPointerCapture() {},
    };
  };
  const [sheet, head, grip, body, inside] = [el(), el(), el(), el(), el()];
  head.parentElement = body;
  head.querySelector = () => grip;
  head.contains = (n) => n === head || n === grip;
  body.contains = (n) => n === inside || head.contains(n);
  sheet.querySelector = () => el();
  sheet.closest = () => null;
  grip.focus = () => (globalThis.document.activeElement = grip);
  globalThis.document = { activeElement: null, documentElement: el() };
  globalThis.innerHeight = 800;
  globalThis.cancelAnimationFrame = () => {};
  globalThis.addEventListener = () => {};
  globalThis.matchMedia = (q) => ({ matches: /reduced-motion/.test(q) || (/landscape/.test(q) ? sideways : narrow), addEventListener() {} });
  const api = createSheet(sheet, head);
  const key = (k) => head.fire("keydown", { key: k });
  return { api, sheet, grip, inside, key };
}

test("the arrows take the panel all the way down and back, and the handle says so", () => {
  const { api, grip, key } = page();
  assert.deepEqual([api.snap, grip.attrs["aria-expanded"], grip.attrs["aria-label"]], ["peek", "true", "Resize panel"]);
  key("ArrowDown");
  key("ArrowDown");
  assert.deepEqual([api.snap, grip.attrs["aria-expanded"], grip.attrs["aria-label"]], ["low", "false", "Show panel"]);
  key("ArrowUp");
  assert.equal(api.snap, "peek");
});

test("Enter on the handle brings it back, and a tap is not counted twice", () => {
  const { api, grip, key } = page();
  key("ArrowDown");
  grip.fire("click", { detail: 1 });
  assert.equal(api.snap, "low");
  grip.fire("click", { detail: 0 });
  assert.equal(api.snap, "peek");
});

test("focus inside the panel moves to the handle before it is hidden", () => {
  const { grip, inside, key } = page();
  globalThis.document.activeElement = inside;
  key("ArrowDown");
  assert.equal(globalThis.document.activeElement, grip);
});

test("a result raises only a panel that is all the way down", () => {
  const { api, key } = page();
  api.raise();
  assert.equal(api.snap, "peek");
  key("ArrowDown");
  api.raise();
  assert.equal(api.snap, "half");
});

test("a phone on its side has no lowest position", () => {
  const { api, key } = page({ sideways: true });
  key("ArrowDown");
  assert.equal(api.snap, "peek");
});
