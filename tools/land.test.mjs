// SPDX-License-Identifier: Apache-2.0
// Nothing on the map is drawn in the sea, and a place that is not known is never shown as known.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { ashore, onLand } from "../public/land.js";
import { geoLayout, project } from "../public/layout.js";
import { placeFor } from "../public/places.js";

const at = (lat, lon) => project(lon < -30.25 ? lon + 360 : lon, lat);
const maps = readdirSync("public/data/cascades").filter((f) => f.startsWith("au-"));
const load = (f) => JSON.parse(readFileSync(`public/data/cascades/${f}`, "utf8"));

test("land and sea are told apart around the world", () => {
  for (const [name, lat, lon] of [["Alice Springs", -23.7, 133.9], ["Kansas", 38, -98], ["Paris", 48.8, 2.3], ["Congo", 0, 22], ["Tokyo inland", 36, 139.4]]) assert.ok(onLand(at(lat, lon)), name);
  for (const [name, lat, lon] of [["Tasman Sea", -38, 160], ["Great Australian Bight", -34, 130], ["Atlantic", 30, -40], ["Mediterranean", 35, 18]]) assert.ok(!onLand(at(lat, lon)), name);
  assert.ok(onLand(ashore(at(-34, 152.5))), "a point off Sydney comes ashore");
});

for (const f of maps)
  test(`${f}: every company is on land, in each view`, () => {
    const g = load(f);
    for (const exposure of [null, true, false])
      for (const showProviders of [false, true])
        for (const [id, p] of geoLayout(g, { exposure, showProviders })) assert.ok(onLand(p.xy), `${id} is in the sea`);
  });

test("a company with no recorded place is never marked as placed", () => {
  let unknown = 0;
  for (const f of maps) {
    const g = load(f);
    const pos = geoLayout(g, { exposure: true });
    for (const n of g.nodes) if (pos.has(n.id) && placeFor(n)?.lat == null) assert.equal(pos.get(n.id).placed, false, n.id), unknown++;
  }
  assert.ok(unknown > 0);
});

test("of two names drawn over each other, the less important one is hidden", async () => {
  const { crowded } = await import("../public/layout.js");
  const at = (left, top, width = 90) => ({ left, top, right: left + width, bottom: top + 17 });
  // Most important first: Woolworths Group over its shareholders, and Coles over Endeavour Group.
  assert.deepEqual(crowded([at(100, 100, 130), at(150, 106, 140), at(100, 200, 40), at(120, 203, 110)]), [1, 3]);
  // Names that only touch both stay, and a hidden name does not hide a third.
  assert.deepEqual(crowded([at(0, 0), at(0, 15), at(89, 0)]), []);
  assert.deepEqual(crowded([at(0, 0), at(80, 0), at(160, 0)]), [1]);
});
