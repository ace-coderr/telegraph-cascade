// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// A person's own situation as a map. Offline: answers are read by the server's own code from fixed replies.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { combine, readAnswer } from "../api/_lib/situation.js";
import { loadCascades, targets } from "../api/_lib/detonate.js";
import { townIn } from "../api/_lib/conditions.js";
import { townPlace } from "../api/_lib/grid.js";
import { inShort } from "../public/next.js";
import { project, situationLayout } from "../public/layout.js";
import { ownFrame, ownWords } from "../public/own-map.js";
import { TOWNS, notRunMap, orgId, placeFromWords, situationGraph, typedGraph, waitingGraph } from "../public/situation-map.js";

const maps = new Map(readdirSync("public/data/cascades").filter((f) => f.startsWith("au-")).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(`public/data/cascades/${f}`, "utf8"))]));
const need = (kind, what, who = []) => ({ kind, what, who, behind: "electricity", if_lost: "work stops" });
const ANSWER = {
  needs: [need("payments", "card payments", ["National Australia Bank", "Metcash"]), need("supplies", "milk and bread", ["Coles"]), need("power", "power for the fridges", ["TasNetworks"]), need("connection", "internet for the card reader", ["Australia Post"])],
  serves: [need("customers", "people buying lunch")],
};
const read = (x) => readAnswer({ answer: JSON.stringify(x) });
function answer({ state = "TAS", town = "Hobart", one = false, first = ANSWER, second = ANSWER, about = "I run a small cafe", ...more } = {}) {
  const lines = combine([{ miner: "First", read: read(first) }, { miner: "Second", read: one ? null : read(second) }], loadCascades());
  const states = state ? [state] : [];
  return { about, answers: [], states, town, place: state ? townPlace(state, town) : null, ...lines, ...more };
}
const map = (r = answer(), options = {}) => situationGraph(r, { maps, ...options });
const node = (g, id) => g.nodes.find((n) => n.id === id);
const org = (g, name) => g.nodes.find((n) => n.name === name && n.id.startsWith("me:org:"));
const linksOf = (g, id) => g.links.filter((l) => l.from === id || l.to === id);

test("a town: you are there, each thing is linked to you, and who is named sits under it", () => {
  const g = map();
  const you = node(g, "me:you");
  assert.equal(you.name, "You, in Hobart");
  assert.deepEqual(situationLayout(g).get("me:you"), { xy: project(147.3272, -42.8821), placed: true });
  for (const kind of ["payments", "supplies", "power", "connection"]) assert.ok(g.links.some((l) => l.from === `me:need:${kind}` && l.to === "me:you"), kind);
  assert.ok(g.links.some((l) => l.from === "me:you" && l.to === "me:serve:customers"), "who relies on you is on the other side of the link");
  assert.ok(g.links.some((l) => l.from === org(g, "TasNetworks").id && l.to === "me:need:power"));
});

test("a state only: you are somewhere in it, with no point, and the lines still reach you", () => {
  const g = map(answer({ town: null }));
  assert.equal(node(g, "me:you").name, "You");
  const at = situationLayout(g).get("me:you");
  assert.equal(at.area, "TAS");
  assert.ok(linksOf(g, "me:you").length >= 5);
});

test("no place: you are said to be in no known place", () => {
  const g = map(answer({ state: null, town: null }));
  const you = node(g, "me:you");
  assert.equal(you.name, "You (location not known)");
  assert.match(you.aria, /No town or state was read/);
  assert.equal(situationLayout(g).get("me:you").placed, false);
});

test("only you are at a place; a head office is told in words, and only when our records have one", () => {
  const g = map();
  assert.deepEqual([...situationLayout(g).keys()], ["me:you"]);
  const bank = org(g, "National Australia Bank");
  assert.ok(bank.place.lat < 0);
  assert.match(bank.aria, /Head office in /);
  const unknown = org(g, "TasNetworks");
  assert.equal(unknown.place, null);
  assert.match(unknown.aria, /head office is not on record/);
});

test("a recorded incident is shown with the map's own standing, and possible never becomes confirmed", () => {
  const g = map();
  // Where one began: the organisation itself.
  const bank = org(g, "National Australia Bank");
  assert.deepEqual([bank.depth, bank.status, bank.tag], [0, "origin", "Incident began here"]);
  // Affected: its own incident node, with a solid link.
  const coles = org(g, "Coles");
  const hit = g.links.find((l) => l.from === "me:inc:au-woolworths-dc" && l.to === coles.id);
  assert.equal(hit.standing, "consequence");
  assert.equal(coles.status, maps.get("au-woolworths-dc").nodes.find((n) => n.id === "org:coles")?.status || coles.status);
  assert.ok(coles.depth >= 1);
  assert.equal(node(g, "me:inc:au-woolworths-dc").status, "origin");
  // Only linked: faint, and the organisation keeps no consequence of its own.
  const metcash = org(g, "Metcash");
  const linked = g.links.find((l) => l.to === metcash.id && l.from.startsWith("me:inc:"));
  assert.deepEqual([linked.standing, linked.status, metcash.standing, metcash.depth], ["possible", "unknown", "possible", 2]);
});

test("what AI suggested is never drawn as fact, and nobody is counted as affected", () => {
  const g = map();
  const suggested = g.links.filter((l) => !l.from.startsWith("me:inc:") && !(l.to.startsWith("me:org:") && l.from.startsWith("me:org:")));
  assert.ok(suggested.length);
  for (const l of suggested) assert.deepEqual([l.ai, l.status, l.standing], [true, "suggested", ""], l.id);
  for (const n of g.nodes) assert.notEqual(n.status, "confirmed", n.id);
  assert.deepEqual(g.findings, []);
  assert.doesNotMatch(JSON.stringify(g.nodes.map((n) => n.aria)), /you (are|were) affected/i);
});

test("what could stop you first is marked, and only that", () => {
  const r = answer();
  const g = map(r);
  const marked = g.nodes.filter((n) => n.first);
  assert.deepEqual(marked.map((n) => [n.id, n.tag]), [[`me:need:${inShort(r).kind}`, "Could stop you first"]]);
  assert.equal(g.links.filter((l) => l.first).length, 1);
});

test("one service or two: a name only one gave, with nothing on record, is left to the panel", () => {
  const second = { needs: ANSWER.needs.map((n) => (n.kind === "power" ? { ...n, who: [] } : n)), serves: ANSWER.serves };
  assert.ok(!org(map(answer({ second })), "TasNetworks"), "one of two gave it");
  assert.ok(org(map(), "TasNetworks"), "both gave it");
  const one = map(answer({ one: true }));
  assert.ok(!org(one, "TasNetworks"));
  assert.ok(org(one, "National Australia Bank"), "our own record of it is enough");
  assert.ok(node(one, "me:need:power"), "the thing itself is still drawn");
  const named = map(answer({ one: true, about: "I get power from TasNetworks" }));
  assert.match(org(named, "TasNetworks").aria, /You named it/);
});

test("a saved answer draws the same map", () => {
  const r = answer();
  assert.deepEqual(situationGraph({ ...r, reusedAt: "2026-12-29T03:04:05.000Z" }, { maps }), situationGraph(r, { maps }));
});

test("what you rely on is on your left, who relies on you on your right, and it all fits with nothing on top of another", () => {
  const kinds = ["supplies", "power", "water", "fuel", "transport", "payments", "connection", "software", "people", "equipment", "rules", "weather"];
  const down = ["customers", "resellers", "community"];
  // A small phone, a phone, a laptop and a computer: the room left beside the panel.
  for (const [w, h] of [[332, 170], [362, 232], [740, 500], [908, 720]])
    for (const count of [1, 2, 5, 9])
      for (const serving of [0, 1, 3]) {
        const made = { needs: kinds.slice(0, count).map((k) => need(k, `my ${k}`, k === "payments" ? ["National Australia Bank"] : [])), serves: down.slice(0, serving).map((k) => need(k, `my ${k}`)) };
        const g = map(answer({ first: made, second: made }));
        const f = ownFrame(g, w, h);
        const where = `${w}x${h}, ${count} and ${serving}`;
        assert.deepEqual(f.at.get("me:you"), [0, 0], where);
        const parts = g.nodes.filter((n) => n.cls && !n.you && f.at.has(n.id));
        assert.equal(parts.length, serving + (f.small ? Math.min(6, count) : count), where);
        assert.ok(f.at.has(g.nodes.find((n) => n.first).id), `${where}: what could stop you first is always shown`);
        for (const n of parts) assert.ok(n.side === "needs" ? f.at.get(n.id)[0] < -f.r * 2 : f.at.get(n.id)[0] > f.r * 2, `${where}: ${n.id} is on its side`);
        const spots = [...f.at.values()];
        for (const [i, p] of spots.entries()) for (const q of spots.slice(i + 1)) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) >= f.r * 2, `${where}: two parts are ${Math.hypot(p[0] - q[0], p[1] - q[1])} apart`);
        const [dx, dy] = f.shift;
        for (const p of f.plates) assert.ok(p.x + dx >= -w / 2 - 1 && p.x + p.w + dx <= w / 2 + 1 && p.y + dy >= -h / 2 - 1 && p.y + p.h + dy <= h / 2 + 1, `${where}: the ${p.cls} panel fits`);
      }
});

test("a phone folds a named company into what it is named for, and marks one that is on record", () => {
  const g = map();
  const small = ownFrame(g, 362, 232);
  assert.ok(![...small.at.keys()].some((id) => id.startsWith("me:org:")));
  assert.ok([...ownFrame(g, 908, 720).at.keys()].some((id) => id.startsWith("me:org:")));
  assert.equal(node(g, "me:need:payments").record, "hit");
  assert.equal(node(g, "me:need:power").record, undefined, "nothing is on record for TasNetworks");
});

test("a mark is only shown for what was read: no reading is not a good one", () => {
  const power = (r) => node(map(answer(r)), "me:need:power").reading;
  const grid = (supplyLost, states = ["TAS"]) => ({ grid: { regions: [{ states, supplyLost, events: [] }], notCovered: [] } });
  assert.equal(power({}), null);
  assert.equal(power(grid(false, ["VIC"])), null, "another state's reading is not yours");
  assert.equal(power(grid(null)), null);
  assert.deepEqual(power(grid(false)), { bad: false, text: "No grid outage reported" });
  assert.deepEqual(power(grid(true)), { bad: true, text: "Grid outage reported" });
  const you = (now) => node(map(answer(), { now }), "me:you").reading;
  assert.equal(you(null), null);
  assert.equal(you({ storm: null }), null);
  assert.equal(you({ named: true, city: "Hobart", storm: { level: "SEVERE" } }).bad, true);
  assert.equal(you({ named: false, city: "Perth", storm: { level: "LOW" } }).text, "Perth: low storm risk");
});

test("the words on the map say what follows, and that AI suggested it", () => {
  const g = map();
  const first = g.nodes.find((n) => n.first);
  assert.match(ownWords(g, first.id, { rest: true }).title, /^Could stop you first: /);
  const power = ownWords(g, "me:need:power");
  assert.deepEqual([power.title, power.text, power.then, power.note], ["If power for the fridges stopped", "Work stops.", "Then customers: work stops.", "Suggested by AI, not checked."]);
  assert.equal(ownWords(g, "me:need:nothing"), null);
});

test("while the answer is on its way the town or state in the words is shown, read as the server reads it", () => {
  for (const [town, [state, lat, lon]] of Object.entries(TOWNS)) {
    assert.equal(townIn(state, `I work in ${town}`), town, town);
    const known = townPlace(state, town);
    assert.deepEqual([known.lat, known.lon], [lat, lon], town);
    assert.equal(placeFromWords(`I work in ${town}`).city, town);
  }
  assert.equal(placeFromWords("I run a stand in Western Australia").area, "WA");
  assert.equal(placeFromWords("I run an online shop"), null);
  assert.equal(placeFromWords("I drive from Sydney to Melbourne"), null, "two states: no one place");
  const g = waitingGraph("I run a small cafe in Hobart");
  assert.deepEqual([g.nodes.map((n) => n.name), g.links], [["You, in Hobart"], []]);
});

test("a typed list has nothing suggested in it", () => {
  const g = typedGraph({ suppliers: ["Inghams", "Nobody Pty"], customers: [], states: ["QLD"] });
  assert.ok(g.links.length);
  for (const l of g.links) assert.deepEqual([l.ai, l.typed], [false, true]);
  for (const n of g.nodes.filter((x) => !x.you)) assert.doesNotMatch(n.aria, /Suggested by AI/);
  assert.equal(orgId({ name: "Nobody Pty" }), "me:org:nobody pty");
});

test("a what-if that did not run shows only what was asked about", () => {
  for (const t of targets()) {
    const g = notRunMap(t);
    assert.deepEqual([g.nodes.map((n) => n.id), g.links, g.notRun], [[t.id], [], true]);
    const [n] = g.nodes;
    assert.deepEqual([n.tag, n.depth, n.status], ["Not simulated", null, "unknown"]);
    assert.equal(situationLayout(g).size, 1, t.id);
  }
});
