// SPDX-License-Identifier: Apache-2.0
// The examples on the main screen: which are shown, that each leads somewhere real, and which of them cost nothing.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SITUATION_EXAMPLES, isExample, mainExamples, hackExamples, freeExamples } from "../public/examples.js";
import { SIM_EXAMPLES, FREE_SIM_EXAMPLE, answer, groups } from "../public/simulate.js";
import { publishedLoss } from "../public/steps.js";
import { asksNoMiner, detonate, targets, loadCascades } from "../api/_lib/detonate.js";
import { INCIDENTS } from "../api/_lib/records.js";

const saved = JSON.parse(fs.readFileSync("public/data/cascades/index.json", "utf8")).cascades;
const incidents = INCIDENTS.map((i) => ({ ...i, ...saved.find((c) => c.id === i.id) }));

test("The main screen starts with the five examples asked for, and keeps the rest behind More examples", () => {
  const { first, more } = mainExamples(incidents);
  assert.deepEqual(first.map((x) => x.words), [
    "I run a small cafe in Hobart",
    "I deliver parcels around Geelong in my own van",
    "What if AWS Sydney fails for a week?",
    "Who did the Woolworths hack reach?",
    "What has the Woolworths hack cost?",
  ]);
  assert.deepEqual(more.map((x) => x.route), ["footprint", "footprint", "detonate", "detonate", "detonate", "detonate", "providers"]);
  assert.equal(more.at(-1).words, "Check a claim's sources");
  const all = [...first, ...more];
  assert.equal(new Set(all.map((x) => x.key)).size, all.length);
  assert.deepEqual(all.filter((x) => x.route === "footprint").map((x) => x.words).sort(), [...SITUATION_EXAMPLES].sort());
  assert.equal(all.filter((x) => x.route === "detonate").length, SIM_EXAMPLES.length);
});

test("Each example has a real target: a hack on record with something to show, or something that can be simulated", () => {
  const { first, more } = mainExamples(incidents);
  const maps = loadCascades();
  for (const x of [...first, ...more, ...freeExamples(incidents)]) {
    if (x.target) assert.ok(targets().some((t) => t.id === x.target), x.words);
    if (x.incidentId) assert.ok(maps.some((g) => g.incidentId === x.incidentId), x.words);
    if (x.route === "money") assert.ok(publishedLoss(maps.find((g) => g.incidentId === x.incidentId)), x.words);
    if (x.route === "affected") assert.ok(incidents.find((i) => i.id === x.incidentId).stats.affected > 0, x.words);
  }
});

test("A hack example is made from the live list, so none names a hack that is not there", () => {
  assert.deepEqual(hackExamples([]), { affected: null, loss: null, sources: null });
  assert.equal(mainExamples([]).first.filter((x) => x.incidentId).length, 0);
  const without = incidents.filter((i) => i.id !== "au-woolworths-dc");
  const { affected, loss, sources } = hackExamples(without);
  assert.equal(loss, null, "nobody else has published a loss");
  assert.doesNotMatch(`${affected.words} ${sources.words}`, /Woolworths/);
  assert.ok(without.some((i) => i.id === affected.incidentId));
  const quiet = incidents.map((i) => ({ ...i, stats: { ...i.stats, affected: 0, quantified: 0 } }));
  assert.deepEqual([hackExamples(quiet).affected, hackExamples(quiet).loss], [null, null]);
});

test("Only the exact sentences, with no website and no answers, count as an example", () => {
  for (const text of SITUATION_EXAMPLES) assert.ok(isExample({ text }) && isExample({ text, answers: [], domain: "" }), text);
  const [text] = SITUATION_EXAMPLES;
  for (const asked of [{ text: text.toLowerCase() }, { text: `${text}.` }, { text: `${text} ` }, { text: "I run a cafe in Hobart" }, { text, domain: "cafe.example.com.au" }, { text, answers: [{ q: "Which state?", a: "TAS" }] }])
    assert.equal(isExample(asked), false, JSON.stringify(asked));
});

test("The examples offered at the limit ask nobody, and the free simulation still gives a real answer", async () => {
  const [affected, loss, grid] = freeExamples(incidents);
  assert.deepEqual([affected.route, loss.route, grid.route, grid.free], ["affected", "money", "detonate", true]);
  assert.ok(asksNoMiner({ target: grid.target }));
  for (const x of SIM_EXAMPLES) assert.ok(!asksNoMiner({ target: x.target }), `${x.label} asks a miner, so it is not offered as free`);
  const r = await detonate({ target: FREE_SIM_EXAMPLE.target, durationHours: FREE_SIM_EXAMPLE.hours, scenario: FREE_SIM_EXAMPLE.scenario, states: FREE_SIM_EXAMPLE.states, env: {} });
  assert.equal(r.calls.length, 0);
  assert.equal(groups(r).hit.length, 1);
  assert.match(answer(r)[0], /VIC/);
});
