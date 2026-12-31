// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// One organisation is one id in a simulation, however it is spelt. Every miner reply here is a stand-in.
import test from "node:test";
import assert from "node:assert/strict";
import { detonate, loadCascades } from "../api/_lib/detonate.js";
import { organisations, addNode, addLink } from "../api/_lib/organisations.js";
import { builtInExample } from "../api/_lib/example-sims.js";
import { SIM_EXAMPLES, groups } from "../public/simulate.js";

/** Answers every miner with `reply(payload)`, and puts fetch back afterwards. */
const clock = Date.now;
let later = 0;
async function stubbed(reply, run) {
  const real = globalThis.fetch;
  // A reply is remembered for a while, so each run is an hour after the last and really reads its own.
  later += 3_600_000;
  Date.now = () => clock() + later;
  globalThis.fetch = async (url, init) => {
    const asked = { url: String(url), ...Object.fromEntries(new URL(url).searchParams), ...JSON.parse(init?.body || "{}") };
    return new Response(JSON.stringify(reply(asked)), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    return await run();
  } finally {
    globalThis.fetch = real;
    Date.now = clock;
  }
}
// Every web address asked about is seen to rely on the provider completely.
const allUse = (payload) => ({
  result: {
    outage: {
      organisations: String(payload.domains || "")
        .split(",")
        .filter(Boolean)
        .map((domain) => ({ domain, affected: "yes", services: [{ service: "Email", hostname: domain, relies: "wholly", exposure: "full", effect: "Stops" }] })),
    },
  },
});
const microsoft = (scenario = "worst") => stubbed(allUse, () => detonate({ target: "provider:microsoft", durationHours: 24, scenario, env: {} }));
const banks = (g) => g.nodes.filter((n) => /\bNAB\b|National Australia Bank/.test(n.name));

test("Microsoft counts the bank once, and keeps both of its links", async () => {
  const g = await microsoft();
  assert.equal(banks(g).length, 1);
  const [bank] = banks(g);
  assert.deepEqual([bank.id, bank.name, bank.depth, bank.status], ["org:nab", "National Australia Bank", 1, "simulated"]);
  assert.deepEqual(g.links.filter((l) => l.to === bank.id).map((l) => l.from).sort(), ["org:australia post", g.origin].sort());
  const names = g.nodes.filter((n) => n.depth > 0).map((n) => n.name);
  assert.equal(new Set(names).size, names.length);
  assert.equal(new Set(g.nodes.map((n) => n.id)).size, g.nodes.length);
});

const HIDDEN = ["MRI Software", "NSW Government", "Urbanise"]; // NAB's own map: who uses its banking.

test("best, baseline and worst each show the bank once, and the counts on the page match the map", async () => {
  const want = { best: [18, 0], baseline: [18, 3], worst: [28, 3] };
  for (const [scenario, [hit, shown]] of Object.entries(want)) {
    const g = await microsoft(scenario);
    assert.equal(banks(g).length, 1, scenario);
    const orgs = g.nodes.filter((n) => n.depth > 0);
    assert.equal(new Set(orgs.map((n) => n.id)).size, orgs.length, scenario);
    // "Would feel it" on the page, the counts sent with the map, and the case compared under it are one number.
    assert.deepEqual([groups(g).hit.length, g.stats.exposed, g.compare.find((c) => c.scenario === scenario).exposed], [hit, hit, hit], scenario);
    assert.equal(g.stats.nodes, g.nodes.length, scenario);
    assert.equal(orgs.filter((n) => HIDDEN.includes(n.name)).length, shown, scenario);
    const ids = new Set(g.nodes.map((n) => n.id));
    assert.ok(g.links.every((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to), scenario);
    assert.equal(new Set(g.links.map((l) => [l.from, l.to, l.kind, l.relation].join("|"))).size, g.links.length, scenario);
    assert.equal(new Set(g.links.map((l) => l.id)).size, g.links.length, scenario);
  }
});

const step = (supplier, customer) => ({ supplier, customer, supplies: "mail", quote: `${supplier} to ${customer}`, source_url: "https://example.com", document_date: "2026-01-01", source_type: "official statement" });
const item = (...names) => ({ order: names.length - 1, organisation: names.at(-1), path: names.slice(1).map((n, i) => step(names[i], n)) });
const relying = (items, target = "org:telstra") => stubbed(() => ({ result: { relies_on_it: items } }), () => detonate({ target, durationHours: 168, scenario: "worst", env: {} }));
const shape = (g) => ({
  nodes: g.nodes.map((n) => [n.id, n.name, n.depth, n.status, n.exposedFromDay]).sort(),
  links: g.links.map((l) => [l.from, l.to, l.relation, l.status, l.exposedFromDay]).sort(),
});

test("two spellings are one node at the nearest step and earliest day, whichever comes first", async () => {
  const far = item("Telstra", "Australia Post", "NAB");
  const near = item("Telstra", "National Australia Bank");
  const one = await relying([far, near]);
  const two = await relying([near, far]);
  assert.deepEqual(shape(one), shape(two));
  assert.equal(banks(one).length, 1);
  const [bank] = banks(one);
  const post = one.nodes.find((n) => n.id === "org:australia post");
  assert.deepEqual([bank.depth, bank.exposedFromDay], [1, post.exposedFromDay]);
  assert.deepEqual(one.links.filter((l) => l.to === bank.id).map((l) => l.from).sort(), ["org:australia post", one.origin].sort());
});

test("a company is not its own customer, however it is spelt, and no organisation is linked to itself", async () => {
  const g = await relying([item("National Australia Bank", "Urbanise", "NAB"), item("National Australia Bank", "NAB", "MRI Software")], "National Australia Bank");
  assert.deepEqual(banks(g).filter((n) => n.depth > 0), []);
  assert.deepEqual(g.nodes.filter((n) => n.depth > 0).map((n) => [n.name, n.depth]).sort(), [["MRI Software", 1], ["Urbanise", 1]]);
  assert.ok(g.links.every((l) => l.from !== l.to && l.to !== g.origin));
});

test("the same claim read under both spellings is one line that keeps both pieces of evidence", () => {
  const graph = { nodes: [], links: [] };
  const claim = (quote) => ({ from: "a", to: "b", kind: "dependency", status: "documented", relation: "B relies on A", evidence: [{ quote }] });
  addLink(graph, claim("first"));
  addLink(graph, claim("second"));
  addLink(graph, claim("first"));
  addLink(graph, { ...claim("self"), to: "a" });
  assert.equal(graph.links.length, 1);
  assert.deepEqual(graph.links[0].evidence.map((e) => e.quote), ["first", "second"]);
});

test("a merged node keeps the services and counts if either way of reaching it counts, in either order", () => {
  const listed = { id: "x", name: "X", depth: 1, status: "unknown", services: [{ service: "Email", hostname: "x.au" }] };
  const further = { id: "x", name: "X", depth: 2, status: "simulated", exposedFromDay: 3, assumed: true, services: [{ service: "Web", hostname: "x.au" }] };
  for (const [first, second] of [[listed, further], [further, listed]]) {
    const graph = { nodes: [], links: [] };
    addNode(graph, structuredClone(first));
    addNode(graph, structuredClone(second));
    const [n] = graph.nodes;
    assert.deepEqual([graph.nodes.length, n.depth, n.status, n.exposedFromDay, n.assumed], [1, 1, "simulated", 3, undefined]);
    assert.deepEqual(n.services.map((s) => s.service).sort(), ["Email", "Web"]);
  }
});

test("names are joined by a recorded web address or the listed spellings, never by share code", () => {
  const who = organisations(loadCascades());
  const same = (a, b) => assert.deepEqual(who(a), who(b), `${a} / ${b}`);
  same("NAB", "National Australia Bank");
  same("CommBank", "Commonwealth Bank");
  same("Home Affairs", "Department of Home Affairs");
  same("Coles Group Limited", "Coles");
  same("Woolworths", "Woolworths Group Limited");
  assert.equal(who("officeworks.com.au").id, who("Officeworks").id);
  assert.equal(who("NAB").name, "National Australia Bank");
  assert.equal(who("officeworks.com.au", "officeworks.com.au").id, "org:officeworks");
  const three = ["Bunnings", "Kmart", "Officeworks"].map((n) => who(n).id);
  assert.equal(new Set(three).size, 3, three.join());
  assert.equal(who("kmart.com.au").id, "org:kmart");
  for (const [a, b] of [["Amazon", "Amazon Web Services"], ["Endeavour", "Endeavour Energy"], ["Commonwealth Bank", "Commonwealth Government"]]) assert.notEqual(who(a).id, who(b).id, `${a} / ${b}`);
});

test("a company known by its web address takes its name when a reply gives one, in either order", () => {
  for (const order of [["officeworks.com.au", "Officeworks"], ["Officeworks", "officeworks.com.au"]]) {
    const graph = { nodes: [], links: [] };
    for (const name of order) addNode(graph, { id: "org:officeworks", name, depth: 1, status: "simulated" });
    assert.deepEqual(graph.nodes.map((n) => n.name), ["Officeworks"]);
  }
});

test("a simulation keeps Bunnings, Kmart and Officeworks apart", async () => {
  const g = await relying([item("Telstra", "Bunnings"), item("Telstra", "Kmart"), item("Telstra", "Officeworks")]);
  assert.deepEqual(g.nodes.filter((n) => n.depth > 0).map((n) => n.name).sort(), ["Bunnings", "Kmart", "Officeworks"]);
  assert.equal(g.stats.exposed, 3);
});

test("a stevedore that is also a listed tenant is one company, with both lines", async () => {
  const reply = (asked) => (asked.organisation ? { organisation: "Port of Melbourne", customers: { top: [{ counterpart: "Patrick Terminals" }] } } : { port: "Melbourne", stevedores: ["Patrick Terminals Ltd"], exposed_industries: [] });
  const g = await stubbed(reply, () => detonate({ target: "infra:port-of-melbourne", durationHours: 720, scenario: "worst", env: {} }));
  const firms = g.nodes.filter((n) => n.depth > 0);
  assert.equal(firms.length, 1);
  assert.deepEqual([firms[0].status, firms[0].tenant ?? false, firms[0].stevedore, g.links.length], ["simulated", false, true, 2]);
});

test("the other four what-if examples come to what they did", async () => {
  const [telstra, aws, , post, port] = SIM_EXAMPLES;
  const run = (e) => detonate({ target: e.target, durationHours: e.hours, scenario: e.scenario, env: {} });
  const chain = [item("Telstra", "Australia Post"), item("Telstra", "Australia Post", "Services Australia")];
  assert.equal((await stubbed(() => ({ result: { relies_on_it: chain } }), () => run(telstra))).stats.exposed, 2);
  assert.equal((await stubbed(allUse, () => run(aws))).stats.exposed, 21);
  assert.equal((await stubbed(() => ({ result: { relies_on_it: [item("Australia Post", "NAB"), item("Australia Post", "Services Australia")] } }), () => run(post))).stats.exposed, 2);
  const harbour = (asked) => (asked.organisation ? { organisation: "Port of Melbourne" } : { port: "Melbourne", stevedores: ["DP World Australia", "Patrick Terminals"], exposed_industries: ["Automotive"] });
  assert.equal((await stubbed(harbour, () => run(port))).stats.exposed, 3);
});

test("saved what-if results have a new name, so none saved before is shown again", () => {
  for (const e of SIM_EXAMPLES) {
    const name = builtInExample({ target: e.target, durationHours: e.hours, scenario: e.scenario });
    assert.match(name, /^cascade\/examples\/sim-v2-[a-z0-9-]+\.json$/);
  }
});
