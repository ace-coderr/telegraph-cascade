// SPDX-License-Identifier: Apache-2.0
// The simulation in plain words: the sentence says what the map holds, and insider terms stay out of it.
import test from "node:test";
import assert from "node:assert/strict";
import { answer, groups, needsSites } from "../public/simulate.js";
import { detonate, targets, SCENARIOS, ruleFor } from "../api/_lib/detonate.js";

const g = (nodes, more = {}) => ({ target: { name: "Telstra" }, horizonDays: 7, nodes: [{ depth: 0, status: "origin" }, ...nodes], ...more });
const hit = (name, day) => ({ name, depth: 1, status: "simulated", ...(day ? { exposedFromDay: day } : {}) });
const jargon = /\b(dependants?|lags?|horizon|exposed|exposure|downstream|DNS|miners?|orders?|baseline before|undefined|NaN|null)\b/i;

test("the answer names who is hit, when, and who comes later", () => {
  assert.deepEqual(answer(g([hit("Australia Post", 4), { name: "NAB", depth: 2, status: "unknown", exposedFromDay: 8 }])), ["Australia Post would feel it, from about day 4.", "If it went on, NAB could feel it from about day 8."]);
  assert.equal(answer(g(["A", "B", "C", "D", "E"].map((n) => hit(n))))[0], "A, B, C and 2 more would feel it.");
  assert.equal(answer(g([hit("A", 6), hit("B", 6)]))[0], "A and B would feel it, from about day 6.");
  assert.equal(answer(g([hit("A", 6), hit("B", 2)]))[0], "A and B would feel it, the first from about day 2.");
  assert.match(answer(g([{ name: "NAB", depth: 1, status: "unknown", exposedFromDay: 9 }], { horizonDays: 1 }))[0], /^Nobody .* within 1 day\.$/);
});
test("no evidence is said plainly, and uncertain ones are never called hit", () => {
  assert.match(answer(g([]))[0], /^Nothing published was found/);
  assert.match(answer(g([{ name: "X", depth: 1, status: "unknown" }]))[0], /^Nobody is counted as hit/);
  assert.match(answer(g([{ name: "X", depth: 1, status: "documented" }]))[0], /^X uses Telstra, going by published/);
  // A company named with a day inside the chosen length, but not counted, is unsure and not "later".
  assert.equal(groups(g([{ name: "Retail", depth: 2, status: "unknown", exposedFromDay: 4 }])).unsure.length, 1);
});
test("every node is in exactly one group, and every explanation avoids insider terms", async () => {
  const real = globalThis.fetch;
  const step = (supplier, customer) => ({ supplier, customer, supplies: "mail", quote: "q", source_url: "https://example.com", document_date: "2026-01-01", source_type: "official statement" });
  const path = [step("Telstra", "Australia Post")];
  const relies_on_it = [{ order: 1, organisation: "Australia Post", path }, ...["NAB", "ATO"].map((n) => ({ order: 2, organisation: n, path: [...path, step("Australia Post", n)] }))];
  globalThis.fetch = async (u) => new Response(JSON.stringify(/8453|devnode/.test(String(u)) ? {} : { result: { query: "impact", reason: "x", relies_on_it } }), { headers: { "content-type": "application/json" } });
  try {
    for (const target of ["org:telstra", "provider:microsoft", "grid:vic1", "infra:port-of-melbourne"])
      for (const scenario of Object.keys(SCENARIOS)) {
        const r = await detonate({ target, scenario, durationHours: 168, states: ["VIC"], backupHours: 8, env: {} });
        const k = groups(r);
        assert.equal(k.hit.length + k.listed.length + k.unclear.length + k.later.length + k.unsure.length, r.nodes.length - 1, `${target} ${scenario}`);
        assert.equal(r.assumptions[0], ruleFor(targets().find((t) => t.id === target), scenario));
        const lines = r.links.map((l) => `${l.from}|${l.to}|${l.relation}`);
        assert.equal(new Set(lines).size, lines.length, "a line is drawn once");
        for (const line of [...answer(r), ...r.assumptions, ...r.wouldChange]) assert.doesNotMatch(line, jargon, `${target} ${scenario}`);
        if (target === "org:telstra") assert.ok(r.links.length > 0, "the stub answered");
      }
  } finally {
    globalThis.fetch = real;
  }
});

test("a power cut with no sites chosen asks where you operate, and is not an empty result", () => {
  const grid = (nodes) => ({ ...g(nodes), target: { id: "grid:nsw1", name: "New South Wales and the ACT power grid" } });
  assert.equal(needsSites(grid([])), true);
  assert.equal(answer(grid([]))[0], "Choose where you operate to see your own sites.");
  const mine = grid([{ id: "you:nsw", name: "Your sites in NSW", depth: 1, status: "simulated", userStated: true, relation: "They are without power." }]);
  assert.equal(needsSites(mine), false);
  assert.equal(answer(mine)[0], "Your sites in NSW: They are without power.");
  assert.equal(needsSites(g([])), false, "only a power grid asks");
});

test("listed tenants are not reported as nobody: the count and what is unknown are said", () => {
  const tenant = (name) => ({ name, depth: 1, status: "documented", tenant: true });
  const many = g([..."ABCDEFGHIJ"].map(tenant).concat({ name: "Dairy", depth: 2, status: "unknown", exposedFromDay: 8 }));
  const said = answer(many);
  assert.ok(said.includes("10 are listed as tenants, and nothing says how soon they'd feel it."), said.join(" "));
});

test("on the port map a tenant is drawn at Melbourne, and an unplaced name is kept off it", async () => {
  const { geoLayout, project } = await import("../public/layout.js");
  const melbourne = { city: "Melbourne", country: "Australia", lat: -37.8328, lon: 144.9183 };
  const nodes = [{ id: "port", name: "Port", depth: 0, place: melbourne }, ...[..."ABCDEFGHIJKL"].map((id) => ({ id, name: id, depth: 1, kind: "organisation", status: "documented", tenant: true, place: melbourne })), { id: "far", name: "Far", depth: 1, kind: "organisation", offMap: true }];
  const pos = geoLayout({ nodes, links: [] });
  assert.equal(pos.has("far"), false);
  const [x, y] = project(melbourne.lon, melbourne.lat);
  // Tasmania's north coast is about 3 degrees south of Melbourne: 54 units down the map.
  for (const id of "ABCDEFGHIJKL") assert.ok(pos.get(id).xy[1] < project(145, -40.5)[1] && Math.hypot(pos.get(id).xy[0] - x, pos.get(id).xy[1] - y) < 110, `${id} at ${pos.get(id).xy.map(Math.round)}`);
});
