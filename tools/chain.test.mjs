// SPDX-License-Identifier: Apache-2.0
// Further along the chain: what a person's suppliers rely on, from documents and public records only.
import test from "node:test";
import assert from "node:assert/strict";
import { shared, suppliersOf } from "../api/_lib/chain.js";
import { combine, readAnswer } from "../api/_lib/situation.js";
import { loadCascades } from "../api/_lib/detonate.js";

const cascades = loadCascades();
const names = (list) => list.map((x) => x.name);
const every = (list) => list.flatMap((x) => [x, ...every(x.then)]);

test("a supplier's own suppliers are followed another step, each with a source", () => {
  const endeavour = suppliersOf("Endeavour Group", cascades);
  const woolworths = endeavour.find((x) => x.name === "Woolworths Group");
  assert.ok(names(woolworths.then).includes("Inghams"));
  for (const org of ["Endeavour Group", "Australia Post", "Bunnings", "Telstra"]) for (const x of every(suppliersOf(org, cascades))) {
    assert.ok(x.source.publisher, `${x.name} has a source`);
    assert.ok(cascades.some((g) => g.incidentId === x.incidentId && g.links.some((l) => l.relation === x.says)), "the map's own words");
  }
});
test("customers are not listed as suppliers, and a company is never its own supplier", () => {
  assert.ok(!names(suppliersOf("Australia Post", cascades)).includes("NAB"), "Australia Post supplies NAB, not the reverse");
  assert.ok(names(suppliersOf("NAB", cascades)).includes("Australia Post"));
  const walk = (list, trail) => { for (const x of list) { assert.ok(!trail.includes(x.name), x.name); walk(x.then, [...trail, x.name]); } };
  walk(suppliersOf("Endeavour Group", cascades, 5), ["Endeavour Group"]);
});
test("a provider seen only in public DNS ends the chain, and an unknown company has none", () => {
  for (const x of every(suppliersOf("Commonwealth Bank", cascades, 4))) if (x.how !== "document") assert.deepEqual(x.then, []);
  assert.deepEqual(suppliersOf("Nobody Such Pty Ltd", cascades), []);
});
test("a shared supplier needs two different companies", () => {
  const list = ["Telstra", "Coles", "Nobody Such Pty Ltd"].map((name) => ({ name, relies: suppliersOf(name, cascades) }));
  assert.deepEqual(shared(list), [{ name: "Akamai", under: ["Telstra", "Coles"] }]);
  assert.deepEqual(shared(list.slice(0, 1)), []);
});

test("a supplier's supplier is not said to be used by the company further down", () => {
  const id = (name) => `org:${name.toLowerCase()}`;
  const link = (from, to, direction, relation) => ({ kind: "dependency", from: id(from), to: id(to), direction, relation, evidence: [{ url: "https://example.com/source", publisher: "Example" }] });
  const map = {
    incidentId: "test",
    nodes: ["Ampol", "BP", "Metcash", "DoorDash"].map((name) => ({ id: id(name), name, kind: "organisation" })),
    links: [
      link("Metcash", "Ampol", "downstream", "Metcash supplies tobacco to Ampol"),
      link("Metcash", "BP", "downstream", "Metcash supplies tobacco to BP"),
      link("Metcash", "DoorDash", "upstream", "DoorDash serves Metcash's Mitre 10 stores"),
    ],
  };
  const list = ["Ampol", "BP", "Metcash", "DoorDash"].map((name) => ({ name, relies: suppliersOf(name, [map]) }));
  // The further step is still listed, under Metcash and in the map's own words.
  assert.deepEqual(names(list[0].relies), ["Metcash"]);
  assert.deepEqual(names(list[0].relies[0].then), ["DoorDash"]);
  assert.deepEqual(names(list[2].relies), ["DoorDash"]);
  // Only Metcash is used directly by two of them. Nothing says Ampol or BP use DoorDash.
  assert.deepEqual(shared(list), [{ name: "Metcash", under: ["Ampol", "BP"] }]);
});

test("one company written two ways is one company", () => {
  const row = { kind: "supplies", what: "fruit", who: ["Woolworths", "Woolworths Group"], behind: "local growers", if_lost: "l" };
  const read = readAnswer({ answer: JSON.stringify({ needs: [row], serves: [] }) });
  const [a, ...rest] = combine([{ miner: "A", read }], cascades).needs[0].names;
  assert.equal(rest.length, 0);
  assert.ok(a.relies.length > 3);
});
