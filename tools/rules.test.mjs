// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// What a map may claim: who was affected, which amounts are losses so far, whose share price is shown, one entry per
// company. Offline: no miner is asked.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { applyStanding, beneficiary, conditional, hedge, hedged, leftOut, marketGroups, mergeTwins, settle, periodOf } from "../public/core.js";
import { amounts, furtherAmounts, incidentOn, weeklyLoss } from "../public/steps.js";
import { INCIDENTS } from "../api/_lib/records.js";
import { latest, snapshot } from "../api/_lib/store.js";

const origin = { id: "org:shop", kind: "organisation", name: "Shop", depth: 0, status: "origin", money: [] };
const org = (name, extra = {}) => ({ id: "org:" + name.toLowerCase(), kind: "organisation", name, status: "estimated", money: [], tags: [], ...extra });
const link = (from, to, kind = "demand", extra = {}) => ({ id: `${from}>${to}`, from, to, kind, status: "estimated", evidence: [], findingIds: [], ...extra });
const effect = (id, subject, status = "stated") => ({ id, key: id, kind: "effect", subject, object: "org:shop", status });
const standing = (node, findings) => applyStanding({ nodes: [origin, node], links: [link("org:shop", node.id)], findings }).nodes[1].standing;
const money = (measure, sign = -1) => ({ low: 5, high: 5, sign, measure });

test("A company only named as where shoppers may go is a possible beneficiary, not affected", () => {
  const named = org("Grocer", { tags: ["possible beneficiary"] });
  assert.equal(standing(named, [effect("f1", named.id)]), "possible");
  // A published figure, or the company's own confirmation, counts it.
  assert.equal(standing({ ...named, money: [money("extra sales", 1)] }, [effect("f1", named.id)]), "consequence");
  assert.equal(standing(named, [effect("f1", named.id, "confirmed")]), "consequence");
  // A company not named as a beneficiary counts on a stated effect, as before.
  assert.equal(standing(org("Supplier"), [effect("f1", "org:supplier")]), "consequence");
});

test("An amount that applies only if something happens is not a loss so far", () => {
  const later = money("Possible loss for the fiscal year if the disruption lasts to the end of January 2027");
  for (const measure of ["sales impact", "Sales lost per week", "earnings (EBIT) impact", "Extra supermarket sales, 8 to 22 December"]) assert.equal(conditional(money(measure)), false, measure);
  assert.equal(conditional(later), true);
  const g = { nodes: [{ ...origin, money: [money("sales impact"), money("Sales lost per week"), later] }] };
  assert.deepEqual(amounts(g, -1).map((x) => x.m.measure), ["sales impact", "Sales lost per week"]);
  assert.deepEqual(furtherAmounts(g).map((x) => x.m), [later]);
  assert.equal(weeklyLoss(g).m.measure, "Sales lost per week");
});

test("Share prices with nothing linking them to the hack are set apart", () => {
  const owners = [origin, org("Hit", { standing: "consequence" }), org("Winner", { standing: "possible", tags: ["possible beneficiary"] }), org("Bystander", { standing: "possible" })];
  const nodes = [...owners, ...owners.map((o) => ({ id: "mkt:" + o.id.slice(4), kind: "market", market: {} }))];
  const { shown, aside } = marketGroups({ nodes, links: owners.map((o) => link(o.id, "mkt:" + o.id.slice(4), "market")) });
  assert.deepEqual(shown.map((n) => n.id), ["mkt:shop", "mkt:hit", "mkt:winner"]);
  assert.deepEqual(aside.map((n) => n.id), ["mkt:bystander"]);
});

test("One company named two ways is one entry, with everything about it", () => {
  const nodes = [origin, org("Drakes", { tags: ["possible beneficiary"] }), org("Drakes Supermarkets", { status: "documented", domain: "drakes.example" }), org("Metcash"), org("Ritchies Stores")];
  const graph = {
    nodes,
    links: [link("org:shop", "org:drakes"), link("org:metcash", "org:drakes supermarkets", "dependency"), link("org:metcash", "org:drakes", "dependency"), link("org:drakes", "org:drakes supermarkets", "dependency")],
    findings: [{ id: "f1", key: "f1", kind: "dependency", subject: "org:drakes supermarkets", object: "org:metcash", status: "documented" }],
    questions: [{ id: "q1", about: "org:drakes supermarkets" }],
  };
  const g = mergeTwins(graph);
  assert.deepEqual(g.nodes.map((n) => n.name), ["Shop", "Drakes", "Metcash", "Ritchies Stores"]);
  assert.deepEqual(g.links.map((l) => `${l.from}>${l.to}`), ["org:shop>org:drakes", "org:metcash>org:drakes"]);
  assert.deepEqual([g.findings[0].subject, g.questions[0].about, g.nodes[1].domain], ["org:drakes", "org:drakes", "drakes.example"]);
  assert.equal(g.nodes.filter(beneficiary).length, 1);
  assert.equal(mergeTwins(g), g, "nothing left to join");
});

test("Every saved map already follows the rules, and is read under them", async () => {
  for (const file of readdirSync(new URL("../public/data/cascades/", import.meta.url)).filter((f) => f.endsWith(".json") && f !== "index.json")) {
    const id = file.replace(/\.json$/, "");
    const saved = snapshot(id);
    const again = settle(saved);
    assert.deepEqual(again.nodes, saved.nodes, id);
    for (const n of saved.nodes.filter((n) => n.standing === "consequence" && n.depth > 0 && beneficiary(n)))
      assert.ok((n.money || []).some((m) => m.low != null) || saved.findings.some((f) => f.subject === n.id && f.status === "confirmed"), `${id}: ${n.name} is counted on being named`);
    const read = await latest(id);
    assert.equal(read.stats.affected, saved.stats.affected, id);
  }
});

// The two statements the rule was written for, word for word from Inghams' notice of 15 December 2026.
const ASSUMED = "The key assumptions supporting this estimate include lower sales volumes into Woolworths, increased levels of wastage and extended weakness in Wholesale channel performance, while there is minimal impact to New Zealand operations.";
const OPEN = "The full financial impact for FY27 remains uncertain and will depend on the duration and extent of the ongoing disruptions, and their effects on the Company and the broader poultry sector.";
const quoted = (id, subject, quote, extra = {}) => ({ ...effect(id, subject), evidence: [{ quote, publisher: "INGHAMS GROUP LIMITED (ASX: ING)" }], ...extra });

test("An assumption or an uncertain statement never counts as affected", () => {
  assert.equal(hedge(ASSUMED), "assumption");
  assert.equal(hedge(OPEN), "uncertain");
  for (const s of ["Customers may be affected.", "We are investigating whether orders were delayed.", "Deliveries could be disrupted next week.", "We expect suppliers to feel it."]) assert.equal(hedge(s), "uncertain", s);
  const plain = ["Some of its systems are impacted as a result of the incident.", "Some systems are impacted and data may have been accessed.", "The disruptions have caused delays.", "Orders stopped on 8 May and resumed."];
  for (const s of plain) assert.equal(hedge(s), null, s);
  for (const quote of [ASSUMED, OPEN, "Customers may be affected."]) assert.equal(standing(org("Buyer"), [quoted("f1", "org:buyer", quote)]), "possible", quote);
  for (const quote of plain) assert.equal(standing(org("Buyer"), [quoted("f1", "org:buyer", quote)]), "consequence", quote);
  // One plain statement is enough, and so is a published figure that is not itself hedged.
  assert.equal(standing(org("Buyer"), [quoted("f1", "org:buyer", OPEN), quoted("f2", "org:buyer", plain[0])]), "consequence");
  assert.equal(hedged(effect("f3", "org:buyer")), null, "a finding with no quote is judged as before");
  const figure = (quote) => [{ ...quoted("f4", "org:buyer", quote), kind: "demand", amount: { low: 5 } }];
  assert.equal(standing(org("Buyer"), figure("We estimate $5 million of extra sales.")), "consequence");
  assert.equal(standing(org("Buyer"), figure("We might see an uplift of $5 million.")), "possible");
});

test("What is left out is shown with its quote and why, and is not written up as affected", () => {
  const inghams = org("Inghams", { status: "confirmed" });
  const sectors = [["Wholesale customers", ASSUMED], ["Poultry sector", OPEN]].map(([name]) => ({ ...org(name), kind: "sector", status: "stated" }));
  const findings = [
    effect("f0", inghams.id, "confirmed"),
    ...sectors.map((n, i) => quoted("f" + (i + 1), n.id, [ASSUMED, OPEN][i], { object: inghams.id, statement: `Inghams names ${n.name.toLowerCase()} among those affected: "${[ASSUMED, OPEN][i]}"` })),
  ];
  const g = settle({ origin: origin.id, nodes: [origin, inghams, ...sectors], links: [link("org:shop", inghams.id), ...sectors.map((n) => link(inghams.id, n.id, "effect"))], findings });
  assert.equal(g.stats.affected, 1);
  assert.deepEqual(g.nodes.filter((n) => n.standing === "possible").map((n) => leftOut(g, n).why), ["An assumption in Inghams' own estimate", "Inghams says the effect is still uncertain"]);
  assert.equal(leftOut(g, g.nodes[1]), null);
  assert.match(g.findings[1].statement, /^Inghams mentions wholesale customers in an assumption: "The key/);
  assert.match(g.findings[2].statement, /^Inghams mentions poultry sector in an uncertain statement: "The full/);
  assert.deepEqual(settle(g).findings, g.findings, "settling twice changes nothing");
});

test("No saved map counts anyone on an assumption or an uncertain statement", () => {
  for (const file of readdirSync(new URL("../public/data/cascades/", import.meta.url)).filter((f) => f.endsWith(".json") && f !== "index.json")) {
    const g = snapshot(file.replace(/\.json$/, ""));
    for (const n of g.nodes.filter((n) => n.standing === "consequence" && n.depth > 0)) {
      const own = g.findings.filter((f) => f.subject === n.id && (f.kind === "effect" || f.kind === "demand") && f.status !== "unaffected" && !f.verification?.failed);
      assert.ok(own.some((f) => !hedged(f)), `${g.incidentId}: ${n.name}`);
    }
  }
  assert.equal(snapshot("au-woolworths-dc").stats.affected, 3);
});

test("Woolworths' two incidents stay apart, and its lost sales belong to the second", () => {
  const meta = INCIDENTS.find((i) => i.id === "au-woolworths-dc");
  assert.deepEqual(meta.events.map((e) => [e.at, !!e.loss]), [["2026-12-04", false], ["2026-12-08", true]]);
  assert.ok(meta.events.every((e) => e.source.at >= e.at && e.source.url.startsWith("https://announcements.asx.com.au/")));
  // The earlier breach, with the Everyday Rewards detail and the Guardian's report of it (onchaindc, #24).
  assert.match(meta.events[0].text, /14 million customer records, including Everyday Rewards members/);
  assert.match(meta.events[0].also.url, /^https:\/\/www\.theguardian\.com\/business\/2026\/dec\/14\//);
  assert.ok(meta.sources.some((s) => s.key === "g14" && s.url === meta.events[0].also.url));
  assert.match(meta.replaySteps[0].known, /including Everyday Rewards members/);
  assert.deepEqual(["2026-12-04", "2026-12-08", "2026-12-14"].map((d) => incidentOn(meta, d)), ["First incident", "Second incident", null]);
  // The saved figure says the same in Woolworths' own words.
  const origin = snapshot("au-woolworths-dc").nodes.find((n) => n.depth === 0);
  assert.match(origin.money.find((m) => m.basis === "confirmed").evidence.quote, /^Since the second incident commenced on 8 December/);
  // An organisation that reported one incident is shown as before.
  assert.ok(INCIDENTS.filter((i) => i !== meta).every((i) => !i.events && incidentOn(i, i.reportedAt) === null));
});

test("A published amount says which days it covers, only when the map says so", () => {
  const n = { id: "org:a" }, m = { low: 180, high: 180, measure: "sales impact" };
  const f = (statement, over = {}) => ({ findings: [{ kind: "demand", subject: "org:a", amount: { low: 180, high: 180 }, statement, ...over }] });
  assert.equal(periodOf(f("A: Group sales lost, 8 to 13 December."), n, m), "8 to 13 December");
  assert.equal(periodOf({ findings: [] }, n, { ...m, measure: "Extra sales, 28 November to 3 December" }), "28 November to 3 December");
  assert.equal(periodOf(f("A: sales lost."), n, m), null);
  assert.equal(periodOf(f("B: sales lost, 8 to 13 December.", { subject: "org:b" }), n, m), null, "another company's days are not borrowed");
  assert.equal(periodOf(f("A: sales lost, 8 to 13 December.", { amount: { low: 200, high: 200 } }), n, m), null, "another amount's days are not borrowed");
});

test("a share price is named for its company, not its code", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const { companyNames } = await import("../public/core.js");
  const dir = new URL("../public/data/cascades/", import.meta.url);
  const names = readdirSync(dir).filter((f) => f.startsWith("au-")).flatMap((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")).nodes.filter((n) => n.kind === "market").map((n) => n.name));
  assert.ok(names.every((n) => !/^(WOW|COL|MTS|EDV|ING|AFG|CBA|PPS|QAN|TLS|WES|DTL) shareholders$/.test(n)), names.join(", "));
  for (const n of ["Woolworths shareholders", "Coles shareholders", "Wesfarmers shareholders", "Australian Finance Group shareholders", "Qantas shareholders"]) assert.ok(names.includes(n), n);
  // A newer map from storage is named the same way when it is read. Without its company, the code stays.
  const g = { nodes: [{ id: "org:x", name: "Acme Group", kind: "organisation" }, { id: "mkt:acm", name: "ACM shareholders", kind: "market" }, { id: "mkt:zzz", name: "ZZZ shareholders", kind: "market" }], links: [{ from: "org:x", to: "mkt:acm", kind: "market" }] };
  assert.deepEqual(companyNames(g).nodes.map((n) => n.name), ["Acme Group", "Acme shareholders", "ZZZ shareholders"]);
});
