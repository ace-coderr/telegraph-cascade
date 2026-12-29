// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// The autonomous investigation, run offline against a scripted miner network. Checks that every node and link
// rests on evidence, that follow-up questions come from findings, that leads never become nodes without a
// primary source, and that replay never shows what was published later.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { investigate, Investigation } from "../api/_lib/cascade.js";
import { withAllowance } from "../api/_lib/telegraph.js";
import { amountOf, relevantSentences, readDependencies, readContracts, readPort, readSpending, keyOf } from "../api/_lib/capabilities.js";
import { mentions, listed } from "../api/_lib/entities.js";
import { projectAsOf, pathTo, diff, isMaterial, marketAsOf, forecastsAsOf, settle, spendingAmount } from "../public/core.js";
import { referenceLags, detonate } from "../api/_lib/detonate.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const step = (supplier, customer, supplies, date) => ({
  supplier,
  customer,
  supplies,
  service: supplies,
  quote: `${customer} relies on ${supplier} for ${supplies}`,
  source_url: `https://${customer.split(" ")[0].toLowerCase()}.example/annual-report.pdf`,
  source_type: "annual report",
  document_date: date,
  checked: "2026-11-30",
  status: "current",
});
const DOCS = {
  "https://asx.example/btl-update.pdf":
    "Beta Logistics Limited advises that the Acme Foods cyber security incident has disrupted ordering and distribution, impacting volumes. The estimated financial impact is between $2 million and $4 million for the half. Lower volumes are expected to affect contract growers who supply the network. Trading continues across all depots.",
  "https://asx.example/zzq-update.pdf":
    "Acme Foods advises that a cyber security incident has disrupted its online ordering. Group sales to 5 December have been impacted by approximately $12 million. Stock availability varies in Victoria and South Australia, with gaps in supply.",
  "https://asx.example/col-update.pdf": "Coles Group provides a trading update for the half. Sales grew strongly across supermarkets.",
};
// What the revenue miner was asked, and what it answers with.
const facts = { asked: [], status: 200, answer: {} };
function network(log) {
  return async (url, opts = {}) => {
    const u = new URL(url);
    log.push(u.host + u.pathname);
    const body = opts.body ? JSON.parse(opts.body) : null;
    if (u.host === "devnode.telegraphprotocol.com")
      return u.pathname.endsWith("/epoch") ? json({ current_epoch: 300 }) : json({ miner: { registration_id: Number(u.pathname.split("/").pop()), activation_status: "active", validation: [{ routable: true }] } });
    if (u.host === "osuwon-footing.ace-won.workers.dev") {
      const org = u.searchParams.get("organisation");
      if (u.searchParams.get("incident")) {
        const shop = (name, url) => ({ shop: name, confirmed_later: { by: "The shop's own notice", url, date: "2026-11-20" } });
        return json({ result: { reason: "Saved run", rewind: { available: true, as_of: "2026-11-10", confirmed_shops: [shop("cited.com.au", "https://acme.example/notice"), shop("uncited.co.nz", "https://uncited.example/notice")] } } });
      }
      if (org === "Acme Foods")
        return json({
          result: {
            query: "impact",
            reason: "Acme Foods links",
            relies_on_it: [{ order: 1, organisation: "Beta Logistics", path: [step("Acme Foods", "Beta Logistics", "chilled freight volumes", "2026-03-01")], effect: "unknown", question: "If Acme Foods stops, what does Beta Logistics lose?" }],
            sells_to_it: [{ order: 1, organisation: "Pack Co", path: [step("Pack Co", "Acme Foods", "packaging", "2025-11-20")], effect: "unknown", question: "Is Pack Co still paid?" }],
          },
          limits: ["A link does not show that a problem passes along it."],
        });
      if (org === "Beta Logistics")
        return json({ result: { query: "impact", reason: "Beta links", relies_on_it: [{ order: 1, organisation: "Gamma Retail", path: [step("Beta Logistics", "Gamma Retail", "store deliveries", "2026-02-02")], effect: "unknown" }], sells_to_it: [] } });
      if (u.searchParams.get("domains"))
        return json({
          result: {
            query: "footing",
            organisations: u.searchParams
              .get("domains")
              .split(",")
              .map((d) => ({ domain: d, read_at: "2026-12-20T00:00:00Z", records: [{ record_type: "NS", hostname: d, record: "a1.akam.net", provider: "Akamai", service: "Akamai Edge DNS", strength: "in use now" }] })),
            shared: [{ provider: "Akamai", strength: "in use now", in_use_now: u.searchParams.get("domains").split(",") }],
          },
        });
      return json({ result: { query: "impact", reason: `"${org}" is not in the dataset` } });
    }
    if (u.host === "adversarialeval.vercel.app") {
      if (u.pathname.includes("asx-company-facts")) {
        facts.asked.push(body);
        const code = body.asset.replace("ASX:", "");
        return facts.status === 200 ? json({ asx_code: code, revenue_aud: 1e9, revenue_currency: "AUD", revenue_year_end: "2026-06-30", revenue_period: "2026A", ...facts.answer }) : json({ error: "down" }, facts.status);
      }
      const e = body.entity;
      if (e === "ZZQ") return json({ filing_count: 1, asx_code: "ZZQ", company: "ACME FOODS LIMITED", filings: ["2026-12-05 Cyber security incident update (price-sensitive)"], urls: ["https://asx.example/zzq-update.pdf"], verified: true });
      if (e === "Beta Logistics" || e === "BTL") return json({ filing_count: 1, asx_code: "BTL", company: "BETA LOGISTICS LIMITED", filings: ["2026-12-09 Update on supply disruption"], urls: ["https://asx.example/btl-update.pdf"], verified: true });
      if (e === "COL") return json({ filing_count: 1, asx_code: "COL", company: "COLES GROUP LIMITED.", filings: ["2026-12-10 Trading update and earnings guidance"], urls: ["https://asx.example/col-update.pdf"], verified: true });
      return json({ filing_count: null, verified: false });
    }
    if (u.host === "telegraph-s2-docgraph.margyn.workers.dev") return json({ content: DOCS[body.content] || "", method: "pdfjs-text-layer", as_of: "2026-12-21T00:00:00Z" });
    if (u.host === "countersign.ink")
      return json({ articles: [{ title: "Coles shoppers surge as Acme Foods cyber incident drags on", url: "https://news.example/a", source: "News Example", published_at: "2026-12-12T01:00:00Z", snippet: "Coles said demand rose." }] });
    if (u.host === "truth.truvian.xyz" && u.pathname.includes("/headlines")) return json({ items: [{ title: "Acme Foods outage continues", url: "https://news.example/b", publisher: "News Example", published_at: "2026-12-13T00:00:00Z" }] });
    if (u.host === "truth.truvian.xyz") return json({ asx_code: u.searchParams.get("ticker"), price_aud: 9.5, answer: "A$9.50", market_status: "closed" });
    if (u.host === "query1.finance.yahoo.com") {
      const index = u.pathname.includes("AXJO");
      const days = ["2026-11-28", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-08", "2026-12-15"];
      return json({ chart: { result: [{ timestamp: days.map((d) => Date.parse(d + "T00:00:00+11:00") / 1000 - 11 * 3600 + 11 * 3600 - 39600 + 39600), indicators: { quote: [{ close: days.map((_, i) => (index ? 8000 + i * 4 : 10 - i * 0.1)) }] } }] } });
    }
    if (u.host === "telegraph-hub.belgiumcentral.cloudapp.azure.com") {
      if (!/Acme Foods/.test(u.searchParams.get("question") || "")) return json({ status: "unknown", brief: "No record" });
      const row = (id, phase, quote, url, published) => ({ id, company: "Acme Foods", phase, basis: "statement", linked_to_incident: true, quote, url, published, publisher: "Acme", source_type: "company_release" });
      return json({
        status: "unknown",
        brief: "Where customer spending went after the Acme Foods cyber incident of 2026-12-01 is unknown: no source read here reports lost sales. What is published: Acme Foods: \"Stores stayed open.\"",
        statements: [row("acme-open", "after", "Stores stayed open.", "https://acme.example/statement", "2026-12-03"), row("acme-old", "before", "Record sales in spring.", "https://acme.example/spring", "2026-10-01")],
        unknown: ["Which competitors could take the demand: no source published by this date names one."],
      });
    }
    if (u.host === "34-153-169-35.sslip.io")
      return json({
        verdict: "Unclear",
        summary: "No report is confirmed as due on the facts given.",
        reporting: {
          answer: "No report is confirmed as due on the facts given.",
          deadlines: [
            { rule: "Security of Critical Infrastructure Act 2018, Part 2B", report_to: "ASD (Australian Cyber Security Centre)", report: "Other cyber security incident with a relevant impact", applies: true, needs: null },
            { rule: "APRA Prudential Standard CPS 234, para 35", report_to: "APRA", report: "Information security incident", applies: null, needs: ["whether it is regulated by APRA"] },
            { rule: "Privacy Act 1988, Part IIIC (s 26WH, 26WK)", report_to: "OAIC and affected people", report: "Finish assessing a suspected eligible data breach", applies: null, needs: ["whether personal information was accessed, disclosed or lost"] },
          ],
        },
      });
    if (u.host === "www.wikidata.org") return json({ search: [] });
    return json({ error: "unexpected " + url }, 404);
  };
}
const SEED = {
  id: "test-acme",
  name: "Acme Foods",
  display: "Acme Foods",
  asx: "ZZQ",
  domain: "acme.example",
  rewind: null,
  consumer: false,
  sector: "Food",
  start: "2026-12-01",
  title: "Cyber incident",
  summary: "",
  services: [],
  timeline: [{ at: "2026-12-01", delta: "Incident reported", known: "Acme Foods reported a cyber incident.", source: { label: "Acme notice", url: "https://acme.example/notice", at: "2026-12-01" } }],
};
// The companies here are made up, so ASX's directory is stood in for.
const directory = () => true;
export async function run(limits = {}, seed = SEED, previous = null) {
  const log = [];
  const original = globalThis.fetch;
  globalThis.fetch = network(log);
  try {
    const g = await investigate(seed, { limits: { placeLookups: 0, budgetMs: 20_000, ...limits }, env: {}, directory, previous });
    return { g, log };
  } finally {
    globalThis.fetch = original;
  }
}

test("One incident grows into a multi-order cascade, each step on evidence", async () => {
  const { g } = await run();
  const by = (name) => g.nodes.find((n) => n.name === name);
  assert.equal(by("Acme Foods").depth, 0);
  const beta = by("Beta Logistics");
  assert.equal(beta.depth, 1);
  assert.ok(["confirmed", "estimated"].includes(beta.status), beta.status);
  assert.deepEqual([beta.money[0].low, beta.money[0].high], [2, 4]);
  assert.equal(by("Gamma Retail").linkSteps, 2, "dependencies are followed from the far end of each chain");
  assert.equal(by("Gamma Retail").depth, null, "a documented dependency has no order number");
  assert.equal(by("Gamma Retail").standing, "possible");
  assert.equal(beta.standing, "consequence");
  assert.equal(by("Gamma Retail").status, "documented");
  const growers = g.nodes.find((n) => n.kind === "sector" && n.name === "Growers");
  assert.ok(growers && growers.status === "stated", "a company's own notice extends the chain");
  // The notice says volumes are expected to affect them, which does not say that it happened.
  assert.deepEqual([growers.standing, growers.depth], ["possible", null]);
  assert.ok(by("Acme Foods shareholders") && by("Acme Foods shareholders").market.stockPct < 0);
  for (const l of g.links) assert.ok(l.evidence?.length || l.findingIds?.length, `link ${l.relation} has no evidence`);
  for (const n of g.nodes.filter((x) => x.depth > 0 && x.kind !== "provider"))
    assert.ok(g.findings.some((f) => f.subject === n.id || f.object === n.id), `${n.name} has no finding`);
  assert.ok(g.findings.some((f) => f.kind === "geography" && f.regions.includes("VIC") && f.regions.includes("SA")));
  assert.equal(g.nodes.find((n) => n.id === g.origin).money[0].low, 12);
});

test("Every incident asks which regulator reports may be due, from the incident facts alone", async () => {
  const { g } = await run();
  const asked = g.questions.filter((q) => q.capability === "obligations");
  assert.equal(asked.length, 1);
  assert.equal(asked[0].status, "answered");
  const regulators = g.nodes.filter((n) => n.kind === "regulator");
  assert.deepEqual(regulators.map((n) => n.id).sort(), ["reg:asd", "reg:oaic"], "APRA is left out where nothing links the organisation to it");
  assert.ok(regulators.every((n) => n.status === "conditional"), "a duty is never shown as confirmed");
  assert.deepEqual(regulators.find((n) => n.id === "reg:oaic").open, ["Needed to confirm: whether personal information was accessed, disclosed or lost"]);
});

test("Follow-up questions come from findings, and media leads need a primary source", async () => {
  const { g } = await run();
  const generated = g.questions.filter((q) => q.generatedFrom);
  assert.ok(generated.length >= 5);
  assert.ok(g.questions.some((q) => q.capability === "document" && q.notice?.code === "BTL"));
  const lead = g.questions.find((q) => q.capability === "disclosures" && q.payload.entity === "COL");
  assert.ok(lead && /names Coles/i.test(lead.reason), "a company named in coverage is checked");
  assert.equal(g.nodes.some((n) => n.ticker === "COL"), false, "a notice that does not name the origin creates no node");
  assert.ok(g.questions.some((q) => q.status === "open" && /what does Beta Logistics lose/i.test(q.text)));
  for (const c of g.calls) assert.ok(c.transport && c.startedAt && c.latencyMs != null);
  assert.ok(g.calls.filter((c) => c.transport === "direct-endpoint").every((c) => c.routedThroughTelegraph === false));
});

test("A share code is kept only when it belongs to the organisation", async () => {
  const original = globalThis.fetch;
  const fallback = network([]);
  const agency = "National Emergency Management Agency";
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    const body = opts.body ? JSON.parse(opts.body) : null;
    if (u.searchParams.get("organisation") === "Theta Foods")
      return json({ result: { query: "impact", reason: "Theta links", relies_on_it: [{ order: 1, organisation: agency, path: [step("Theta Foods", agency, "relief supplies", "2026-03-01")] }], sells_to_it: [] } });
    if (u.host === "adversarialeval.vercel.app" && body.entity === agency) return json({ filing_count: 0, asx_code: "AU1", company: "THE AGENCY GROUP AUSTRALIA LTD", filings: [], urls: [], verified: true });
    if (u.host === "telegraph-hub.belgiumcentral.cloudapp.azure.com")
      return json({ status: "evidence", estimated: [], competitors: [{ name: "Aldi", ticker: "AU1", evidence: [] }, { name: "Coles", ticker: "COL", evidence: [] }] });
    return fallback(url, opts);
  };
  try {
    const g = await investigate({ ...SEED, name: "Theta Foods", display: "Theta Foods", consumer: true }, { limits: { placeLookups: 0, budgetMs: 20_000 }, env: {}, directory });
    const by = (name) => g.nodes.find((n) => n.name === name);
    assert.ok(!by(agency).ticker, "a government agency does not take a property company's code");
    assert.notEqual(by(agency).industry, "Real Estate Management & Development");
    assert.ok(!by("Aldi").ticker, "a code from another miner is checked too");
    assert.equal(by("Coles").ticker, "COL");
    assert.equal(g.nodes.some((n) => n.id === "mkt:au1"), false);
  } finally {
    globalThis.fetch = original;
  }
});

test("Limits stop the investigation and leave the rest visibly deferred", async () => {
  const { g } = await run({ maxCalls: 4 });
  assert.ok(g.calls.filter((c) => c.miner).length <= 4);
  assert.ok(g.questions.some((q) => q.status === "deferred"));
});

test("A chain that uses up the call limit still leaves the shared-provider pass its calls", async () => {
  // With shops from the rewind the full run makes 16 miner calls, the last one for providers. At 14 the queue used to
  // spend every call and the providers layer disappeared; now the queue defers its own questions instead.
  const { g } = await run({ maxCalls: 14 }, { ...SEED, rewind: "acme-2026-12" });
  assert.ok(g.calls.filter((c) => c.miner).length <= 14);
  assert.ok(g.questions.some((q) => q.status === "deferred"));
  const infra = g.questions.filter((q) => q.capability === "infrastructure");
  assert.ok(infra.length && infra.every((q) => q.status === "answered"));
  assert.ok(g.nodes.some((n) => n.kind === "provider"));
});

test("Spending with no published figure keeps the miner's own sentence and its sourced statements", async () => {
  const { g } = await run({}, { ...SEED, consumer: true });
  const origin = g.nodes.find((n) => n.id === g.origin);
  assert.ok(origin.open.some((o) => /^Where customer spending went after the Acme Foods cyber incident of 2026-12-01 is unknown/.test(o)));
  assert.ok(!origin.open.some((o) => /no checked record yet/.test(o)));
  const stated = g.findings.filter((f) => f.verification?.method === "Statement quoted by the spending miner");
  assert.equal(stated.length, 1, "only the statement made after the incident");
  assert.deepEqual([stated[0].status, stated[0].evidence[0].url, stated[0].publishedAt], ["stated", "https://acme.example/statement", "2026-12-03"]);
  assert.ok(g.questions.some((x) => x.status === "open" && /Which competitors could take the demand/.test(x.text)));
  assert.equal(projectAsOf(g, "2026-12-02").findings.some((f) => f.id === stated[0].id), false);
});

test("Replay shows only what was published by the chosen day", async () => {
  const { g } = await run();
  const early = projectAsOf(g, "2026-12-04");
  assert.ok(early.findings.every((f) => f.publishedAt <= "2026-12-04"));
  const beta = early.nodes.find((n) => n.name === "Beta Logistics");
  assert.equal(beta.status, "documented", "known from an earlier document, no effect reported yet");
  assert.equal(beta.money.length, 0);
  assert.equal(early.nodes.some((n) => n.name === "Growers"), false);
  const late = projectAsOf(g, "2026-12-20");
  assert.ok(late.nodes.some((n) => n.name === "Growers"));
  const mkt = early.nodes.find((n) => n.kind === "market");
  if (mkt) assert.ok(mkt.market.series.every((x) => x[0] <= "2026-12-04"));
});

test("Replay restores links, answers, calls and forecasts to what was known that day", async () => {
  const { g } = await run();
  const day = "2026-12-04";
  const early = projectAsOf(g, day);
  const known = new Set(early.findings.map((f) => f.id));
  for (const l of early.links) {
    assert.ok(!(l.evidence || []).some((e) => e.publishedAt > day), `${l.relation}: later evidence`);
    assert.ok((l.findingIds || []).every((id) => known.has(id)), `${l.relation}: later finding`);
  }
  const beta = early.nodes.find((n) => n.name === "Beta Logistics");
  assert.equal(early.links.find((l) => l.from === beta.id || l.to === beta.id).status, "documented", "confirmed only by a later notice");
  assert.ok(early.questions.every((q) => !q.answer), "answers were written by a later run");
  assert.ok(early.calls.every((c) => !/2026-12-(0[5-9]|1|2)/.test(c.question || "")), "no later notice is named in a call");
  assert.ok(marketAsOf({ base: { date: "2026-12-02", close: 1 }, series: [["2026-12-02", 1], ["2026-12-09", 2]], indexSeries: [["2026-12-02", 1], ["2026-12-09", 2]] }, "2026-12-03").indexSeries.every((x) => x[0] <= "2026-12-03"));
  // A replay of a day after everything was published is the live map.
  const now = projectAsOf(g, "2099-01-01");
  assert.deepEqual(now.links.map((l) => [l.id, l.status]), g.links.map((l) => [l.id, l.status]));

  const rows = [{ issuedAt: "2026-12-10", resolvedAt: "2026-12-14", outcome: 1 }, { issuedAt: "2026-12-15", resolvedAt: null, outcome: null }];
  assert.deepEqual(forecastsAsOf(rows, "2026-12-12").map((r) => [r.issuedAt, r.outcome]), [["2026-12-10", null]]);
  assert.equal(forecastsAsOf(rows, "2026-12-14")[0].outcome, 1);
  assert.equal(forecastsAsOf(rows, null).length, 2);
});

test("A case can hold the miner's shop list to the notices it cites, on the dates it cites", async () => {
  const { g } = await run({}, { ...SEED, rewind: "acme-2026-12", citedShopsOnly: true });
  assert.equal(g.nodes.find((n) => n.name === "cited.com.au").firstSeen, "2026-12-01");
  assert.equal(g.nodes.some((n) => n.name === "uncited.co.nz"), false);
  assert.equal(g.findings.find((f) => f.kind === "method").publishedAt, "2026-12-01");
  assert.equal(projectAsOf(g, "2026-11-30").nodes.some((n) => n.name === "cited.com.au"), false);
});

test("Paths, diffs and materiality", async () => {
  const { g } = await run();
  const chain = pathTo(g, g.nodes.find((n) => n.name === "Gamma Retail").id);
  assert.equal(chain.length, 2);
  const before = projectAsOf(g, "2026-12-04");
  const d = diff(before, g);
  assert.ok(d.addedNodes.length > 0 && d.statusChanges.length > 0);
  assert.ok(isMaterial(d));
  assert.equal(isMaterial(diff(g, g)), false);
});

test("A quote that is not in the cited page lowers the finding and takes its amount off the map", async () => {
  const claim = "The incident cost Alpha Foods $900 million in sales this half.";
  const estimate = "Coles picked up an extra $360 million in sales while Acme was offline.";
  // Each run has its own name and links: the miner client reuses the answer to an identical request.
  const investigateWith = async (tag, page) => {
    const original = globalThis.fetch;
    const fallback = network([]);
    globalThis.fetch = async (url, opts = {}) => {
      const u = new URL(url);
      if (u.searchParams.get("incident"))
        return json({ result: { reason: "Saved run", rewind: { available: true, as_of: "2026-12-09", relies_on_it: [{ organisation: "Alpha Foods", supplies: "buys chilled freight", quote: "Acme supplies Alpha Foods", source_url: "https://alpha.example/annual.pdf", document_date: "2026-02-01", reported_later: { reported: "lost sales", url: `https://alpha.example/update-${tag}`, by: "Alpha Foods", date: "2026-12-08", quotes: [claim] } }] } } });
      if (u.host === "telegraph-hub.belgiumcentral.cloudapp.azure.com")
        return json({ status: "evidence", estimated: [{ id: "r1", company: "Coles", phase: "after", linked_to_incident: true, measure: "extra sales", estimated_by: "An analyst", quote: estimate, url: `https://news.example/coles-${tag}`, publisher: "News Example", published: "2026-12-09" }], competitors: [{ name: "Coles", evidence: ["r1"] }] });
      if (u.host === "telegraph-s2-docgraph.margyn.workers.dev") return json({ content: page, method: "text" });
      return fallback(url, opts);
    };
    try {
      return await investigate({ ...SEED, name: `Acme ${tag}`, display: `Acme ${tag}`, rewind: `acme-${tag}`, consumer: true }, { limits: { placeLookups: 0, budgetMs: 20_000 }, env: {}, directory });
    } finally {
      globalThis.fetch = original;
    }
  };
  const filler = "This page describes the company, its board, its stores and its supply arrangements. ".repeat(5);

  const failed = await investigateWith("missing", filler);
  const by = (g, name) => g.nodes.find((n) => n.name === name);
  assert.equal(by(failed, "Alpha Foods").status, "reported");
  assert.deepEqual(by(failed, "Alpha Foods").money, []);
  assert.deepEqual(by(failed, "Coles").money, []);
  assert.equal(by(failed, "Coles").status, "reported");
  for (const l of failed.links.filter((l) => [by(failed, "Alpha Foods").id, by(failed, "Coles").id].includes(l.to))) {
    assert.notEqual(l.status, "confirmed", l.relation);
    assert.ok(!l.money, l.relation);
  }
  for (const f of failed.findings.filter((f) => f.verification?.matched === false && f.evidence.some((e) => e.quote === claim || e.quote === estimate)))
    assert.deepEqual([f.status, f.amount ?? null], ["reported", null], f.statement);

  // The same words, spaced differently by the text layer, still match and nothing is lowered.
  const matched = await investigateWith("present", `${filler}${claim.replace("million", "mil lion")} ${estimate}`);
  assert.equal(by(matched, "Alpha Foods").status, "confirmed");
  assert.equal(by(matched, "Alpha Foods").money[0].low, 900);
  assert.equal(by(matched, "Coles").money[0].low, 360);

  // A page that could not be read is not a failed check.
  const unreadable = await investigateWith("blocked", "Access to this site is denied. " + filler);
  assert.equal(by(unreadable, "Alpha Foods").money[0].low, 900);
});

test("Normalisers keep figures, quotes and dates exactly as published", () => {
  assert.deepEqual(amountOf("between $10 million and $20 million for the 1H27 period"), { low: 10, high: 20, currency: "AUD", unit: "million" });
  assert.deepEqual(amountOf("impacted by approximately $180 million"), { low: 180, high: 180, currency: "AUD", unit: "million" });
  assert.equal(amountOf("no material financial impact"), null);
  const s = relevantSentences("For personal use only. Woolworths is a significant customer of Inghams, and the incident disrupted ordering. Unrelated text here that is long enough to count.", ["Woolworths"]);
  assert.equal(s.length, 1);
  const d = readDependencies({ result: { reason: "x", relies_on_it: [{ order: 1, organisation: "B", path: [step("A", "B", "x", "2026-01-01")] }] } }, "org:a");
  assert.equal(d.links[0].evidence[0].publishedAt, "2026-01-01");
  assert.equal(d.links[0].status, "documented");
});

test("Company names in text are matched conservatively", () => {
  const codes = (t) => mentions(t).map((c) => c.code).sort();
  assert.deepEqual(codes("Inghams withdraws guidance after Woolworths cyber incident"), ["ING", "WOW"]);
  assert.deepEqual(codes("Coles estimates $360M boost"), ["COL"]);
  assert.deepEqual(codes("A star player on a global stage"), []);
  assert.equal(listed("Endeavour Group").code, "EDV");
  assert.equal(listed("Not A Listed Company Pty"), null);
});

test("A name or ticker matches whole words only, never part of another word", async () => {
  const notice = "We are unable to say more about our systems, and the inability to take orders has disrupted sales by $5 million.";
  assert.deepEqual(relevantSentences(notice, ["NAB"], 5, { names: true }), []);
  assert.equal(relevantSentences("The NAB incident disrupted our settlement runs for two days this week.", ["NAB"], 5, { names: true }).length, 1);
  const codes = (t) => mentions(t).map((c) => c.code).sort();
  assert.deepEqual(codes("Gujarat Police nab accused in Maharashtra"), []);
  assert.deepEqual(codes("We will make every endeavour to restore service"), []);
  assert.deepEqual(codes("The Department of Finance issued advice on insurance"), []);
  assert.deepEqual(codes("NAB, ANZ and Australian Finance Group report delays"), ["AFG", "ANZ", "NAB"]);

  // End to end: a customer's notice about its own trouble must not become a confirmed effect of the NAB incident.
  const original = globalThis.fetch;
  const fallback = network([]);
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    const org = u.searchParams.get("organisation");
    if (org === "NAB")
      return json({ result: { query: "impact", reason: "NAB links", relies_on_it: [], sells_to_it: [{ order: 1, organisation: "Beta Logistics", path: [step("Beta Logistics", "NAB", "courier runs", "2026-02-01")], effect: "unknown" }] } });
    if (u.host === "telegraph-s2-docgraph.margyn.workers.dev")
      return json({ content: `Beta Logistics Limited advises of a cyber security incident on its own systems. ${notice} ${"Trading continues across all depots this week. ".repeat(4)}`, method: "pdfjs-text-layer" });
    return fallback(url, opts);
  };
  try {
    const g = await investigate({ ...SEED, id: "test-nab", name: "NAB", display: "NAB", asx: "NAB" }, { limits: { placeLookups: 0, budgetMs: 20_000 }, env: {}, directory });
    const beta = g.nodes.find((n) => n.name === "Beta Logistics");
    assert.equal(beta.status, "documented", "its own notice does not name NAB");
    assert.equal(beta.money.length, 0);
    assert.equal(g.findings.some((f) => /affected it/.test(f.statement)), false);
  } finally {
    globalThis.fetch = original;
  }
});

test("Investor reaction is recomputed from closes available on the day", () => {
  const m = { base: { date: "2026-12-01", close: 10 }, series: [["2026-12-01", 10], ["2026-12-02", 9], ["2026-12-09", 8]], indexSeries: [["2026-12-01", 100], ["2026-12-02", 101], ["2026-12-09", 102]] };
  const a = marketAsOf(m, "2026-12-03");
  assert.equal(a.stockPct, -10);
  assert.equal(a.marketPct, 1);
  assert.equal(a.abnormalPct, -11);
  assert.equal(a.latest.date, "2026-12-02");
});

test("Detonate timing comes from observed disclosure lags in saved cascades", () => {
  const dir = "public/data/cascades";
  const cascades = fs.readdirSync(dir).filter((f) => f.startsWith("au-")).map((f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")));
  const lags = referenceLags(cascades);
  for (const r of lags.rows) {
    assert.ok(r.lagDays >= 0 && r.lagDays <= 60);
    assert.ok(r.at >= "2026-12-01");
  }
  assert.ok(Object.keys(lags.summary).length >= 1);
});

test("Port (#6596) and contracts (#7116) normalisers and Port of Melbourne Detonate", async () => {
  const port = readPort({
    port: "Melbourne",
    locode: "AUMEL",
    state: "VIC",
    stevedores: ["DP World Australia", "Patrick Terminals"],
    exposed_industries: ["Retail & Supermarkets", "Cold-Chain & Agriculture"],
    wait_hours: 3,
    wait_hours_basis: "marine_weather_estimate",
    congestion_level: "low",
    vessels_waiting_measured: false,
    sources: ["Open-Meteo Marine API"],
    caveats: ["Baltic ports use Digitraffic AIS; non-Baltic ports use marine weather estimate."],
    as_of: "2026-12-27T00:00:00Z",
    answer: "Port of Melbourne (AUMEL): low congestion, 3h wait.",
  });
  assert.equal(port.locode, "AUMEL");
  assert.equal(port.stevedores.length, 2);

  const contracts = readContracts(
    {
      organisation: "Port of Melbourne",
      disclosed: {
        relies_on_it: [
          {
            dated: "as at 2024-08-31",
            list: [
              {
                counterpart: "Louis Dreyfus Company",
                detail: "F Appleton Dock grain export terminal",
                relation: "berth tenant",
                source_url: "https://www.portofmelbourne.com/semp-2024.pdf",
              },
              {
                counterpart: "Mobil Refining Australia Pty Ltd",
                detail: "Holden Dock liquid bulk berth",
                relation: "berth tenant",
                source_url: "https://www.portofmelbourne.com/semp-2024.pdf",
              },
            ],
          },
        ],
      },
      customers: {
        top: [
          {
            counterpart: "Services Australia",
            contracts: 5,
            total_aud: 182089745.6,
            largest: { notice: "CN4219128", for: "Postal Services", published: "2026-02-11", source_url: "https://api.tenders.gov.au/ocds/findById/CN4219128" },
          },
        ],
      },
    },
    "org:australia post",
  );
  assert.equal(contracts.known, true);
  assert.equal(contracts.links.length, 3);
  for (const l of contracts.links) {
    assert.match(l.relation, /^relies on /);
    assert.equal(l.evidence[0].quote, null);
    assert.ok(l.evidence[0].record);
  }

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    if (u.host === "countersign.ink") {
      return json({
        port: "Melbourne",
        locode: "AUMEL",
        state: "VIC",
        stevedores: ["DP World Australia", "Patrick Terminals"],
        exposed_industries: ["Retail & Supermarkets", "Cold-Chain & Agriculture"],
        wait_hours: 3,
        congestion_level: "low",
        caveats: ["Marine weather estimate for non-Baltic ports."],
        as_of: "2026-12-27T00:00:00Z",
        answer: "Port of Melbourne low congestion.",
      });
    }
    if (u.host === "moneyowed.38-49-216-59.sslip.io") {
      return json({
        organisation: "Port of Melbourne",
        disclosed: {
          relies_on_it: [
            {
              dated: "2024-08-31",
              list: [
                { counterpart: "Louis Dreyfus Company", detail: "Grain terminal", source_url: "https://www.portofmelbourne.com/semp.pdf" },
                { counterpart: "Cement Australia Pty Ltd", detail: "Cement berth", source_url: "https://www.portofmelbourne.com/semp.pdf" },
                { counterpart: "Svitzer", detail: "30-31 South Wharf: Wharf not used for commercial shipping", source_url: "https://www.portofmelbourne.com/semp.pdf" },
              ],
            },
          ],
        },
      });
    }
    return realFetch(url);
  };
  try {
    const best24 = await detonate({ target: "infra:port-of-melbourne", durationHours: 24, scenario: "best", env: {} });
    const worst720 = await detonate({ target: "infra:port-of-melbourne", durationHours: 720, scenario: "worst", env: {} });
    assert.ok(worst720.stats.exposed > best24.stats.exposed, `30D worst (${worst720.stats.exposed}) exposes more than 24H best (${best24.stats.exposed})`);
    assert.ok(best24.assumptions.some((a) => /^Assumed delay, not from any source: terminal operators stop on day 2/.test(a)));
    assert.ok(worst720.assumptions.some((a) => /^Assumed delay, not from any source: industries/.test(a)));
    // Tenants come from a published list: they rely on the port in every scenario and are never counted as exposed.
    for (const g of [best24, worst720]) {
      const idle = g.nodes.find((x) => x.name === "Svitzer");
      assert.equal(idle.unclear, true);
      assert.equal(idle.status, "documented");
      assert.match(idle.relation, /^is a listed tenant of Port of Melbourne, use unclear: .*not used for commercial shipping$/);
      assert.doesNotMatch(g.links.find((l) => l.to === idle.id).relation, /relies on/);
    }
    for (const g of [best24, worst720])
      for (const name of ["Louis Dreyfus Company", "Cement Australia Pty Ltd"]) {
        const n = g.nodes.find((x) => x.name === name);
        assert.equal(n.status, "documented");
        assert.equal(n.exposedFromDay, undefined);
        assert.match(n.relation, /^relies on Port of Melbourne/);
        const e = g.links.find((l) => l.to === n.id).evidence[0];
        assert.equal(e.quote, null);
        assert.ok(e.record);
        assert.equal(e.publishedAt, null, "the list's as-at date does not stand in for a publication date");
      }
    assert.ok(worst720.portConditions && worst720.portConditions.locode === "AUMEL");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("A close that only one price history holds is not reported as checked by two", async () => {
  const { readReaction, eventStudy } = await import("../api/_lib/markets.js");
  const close = (date, value, agreement = "agree") => ({ date, close: value, agreement });
  const answer = (agreement, names, text = "") => ({
    answer: text,
    base: close("2026-12-03", 10, agreement),
    index_base: close("2026-12-03", 100),
    windows: [{ trading_days_after: 0, date: "2026-12-04", close: 9, traded: true }],
    index_closes: [close("2026-12-04", 101)],
    sources: [...names.map((n) => ({ name: n + " daily history (ASX:ZZQ)", url: "https://example.com/" + n })), { name: "CNBC daily history (S&P/ASX 200)", url: "https://example.com/index" }],
  });
  const read = (...a) => readReaction(answer(...a), "ZZQ", "2026-12-04");
  const both = read("agree", ["CNBC", "Yahoo"]);
  assert.equal(both.checked, true);
  assert.deepEqual([both.stockPct, both.marketPct, both.sources.length], [-10, 1, 2]);
  assert.match(read("one source", ["CNBC", "Yahoo"]).method, /not checked against a second/);
  assert.equal(read("agree", ["CNBC", "Yahoo"], "some dates held by one history only").checked, false);
  const single = read("agree", ["Yahoo"]);
  assert.equal(single.checked, false);
  assert.match(single.method, /one source/);
  assert.equal(readReaction(answer("agree", []), "ZZQ", "2026-12-04").ok, false, "a figure with no source is not shown");

  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const index = String(url).includes("AXJO");
    const t = ["2026-12-02", "2026-12-06"].map((d) => Date.parse(d + "T23:00:00Z") / 1000);
    return new Response(JSON.stringify({ chart: { result: [{ timestamp: t, indicators: { quote: [{ close: index ? [100, 101] : [10, 9] }] } }] } }));
  };
  try {
    const failed = { ok: false, provenance: { error: "Refused" } };
    const e = await eventStudy("ZZF", "2026-12-04", { askMiner: async () => failed });
    assert.equal(e.provenance.transport, "public-data");
    assert.match(e.provenance.provider, /Yahoo Finance.*fallback: no usable answer/);
    assert.equal(e.provenance.fallbackReason, "Refused");
    assert.equal(e.checked, false);
    assert.match(e.method, /one source/);
  } finally {
    globalThis.fetch = real;
  }
});

test("Revenue is asked only of the listed companies the incident reached, and only a matching earlier year is used", async () => {
  const ask = async (answer, status = 200) => {
    Object.assign(facts, { asked: [], status, answer });
    // An earlier start than other tests use, so that no answer comes from the cache.
    const { g } = await run({}, { ...SEED, start: "2026-11-30" });
    return { g, asked: facts.asked.map((b) => b.asset).sort(), rows: g.nodes.filter((n) => n.revenue) };
  };
  const good = await ask({});
  assert.deepEqual(good.asked, ["ASX:BTL", "ASX:ZZQ"], "not Coles, which may only gain");
  assert.ok(facts.asked.every((b) => b.on === "2026-11-30"), "as of the day the incident began");
  assert.equal(good.rows.length, 2);
  // Each of these leaves the figure missing. The miner's answers are cached, so each starts from a fresh input.
  for (const bad of [{ asx_code: "XYZ" }, { asx_code: null }, { revenue_year_end: "2027-06-30" }, { revenue_currency: undefined }, { revenue_aud: null }]) {
    const { readRevenue } = await import("../api/_lib/capabilities.js");
    const v = readRevenue({ asx_code: "BTL", revenue_aud: 1e9, revenue_currency: "AUD", revenue_year_end: "2026-06-30", ...bad });
    assert.ok(!v || v.code !== "BTL" || v.yearEnd >= "2026-11-30", JSON.stringify(bad));
  }
});

test("names in a disconnected path raise no disclosure or frontier questions", async () => {
  const inv = new Investigation({ id: "t-disc", name: "Solo Co", display: "Solo Co", start: "2026-01-01" }, { limits: { placeLookups: 0, budgetMs: 60000 }, env: {}, directory: () => true });
  inv.call = async () => ({
    ok: true,
    provenance: { id: "call-1" },
    data: {
      result: {
        relies_on_it: [{ organisation: "Far Co", order: 2, path: [step("Left Co", "Right Co", "packing", "2026-01-02"), step("Right Co", "Far Co", "freight", "2026-01-03")] }],
      },
    },
  });
  inv.place = async () => {};
  inv.node({ id: keyOf("Solo Co"), name: "Solo Co", kind: "organisation", status: "origin", depth: 0 });
  await inv.dependencies({ id: "q0", capability: "dependencies", about: keyOf("Solo Co"), payload: { organisation: "Solo Co", depth: 2 }, depth: 0, reason: "test" });
  // Left Co, Right Co and Far Co sit on the map but on no link back to the origin: nothing is followed.
  assert.ok(!inv.questions.some((x) => x.capability === "disclosures"));
  assert.ok(!inv.questions.some((x) => x.payload?.organisation === "Far Co"));
});

test("a 'part of' component reads its own labelled figure, never the group total", () => {
  const quote = "Group sales to 13 December have been negatively impacted by approximately $180 million with an impact of approximately $140 million in Australian Food";
  const amount = { low: 180, high: 180, currency: "AUD", unit: "million" };
  assert.equal(spendingAmount("The part of the group sales lost, 8 to 13 December, that was in Australian Food", quote, amount).low, 140);
  // Not a component: the first figure stands.
  assert.equal(spendingAmount("Group sales lost, 8 to 13 December", quote, amount).low, 180);
  // A component with no figure tied to its label, or no label at all, stays unknown rather than taking the total.
  assert.equal(spendingAmount("The part of the group sales lost that was in New Zealand Food", quote, amount), null);
  assert.equal(spendingAmount("The part of the group sales lost", quote, amount), null);
  // Billions scale to millions; a single-figure quote is never re-read as a component.
  assert.equal(spendingAmount("The part of the loss in US Food", "The group lost $2 billion with $1.5 billion in US Food", { low: 2e3, high: 2e3 }).low, 1500);
  assert.equal(spendingAmount("The part of the loss in Australian Food", "Sales fell $180 million in Australian Food", amount).low, 180);
});

test("readSpending applies the component rule and settle lifts stored components out of node money", () => {
  const quote = "Group sales to 13 December have been negatively impacted by approximately $180 million with an impact of approximately $140 million in Australian Food";
  const sp = readSpending({
    status: "evidence",
    confirmed: [
      { id: "f36", company: "Grocer Co", measure: "The part of the group sales lost, 8 to 13 December, that was in Australian Food", quote, publisher: "ASX", linked_to_incident: true, phase: "after" },
      { id: "f37", company: "Grocer Co", measure: "Group sales lost, 8 to 13 December", quote, publisher: "ASX", linked_to_incident: true, phase: "after" },
    ],
  });
  assert.equal(sp.confirmed[0].amount.low, 140);
  assert.equal(sp.confirmed[1].amount.low, 180);
  // A stored map read before the fix: the component's 140 is recovered and never summed into the 180 it belongs to.
  const graph = {
    incidentId: "t-spend",
    nodes: [{ id: "grocer co", name: "Grocer Co", kind: "organisation", depth: 0, status: "origin", money: [{ low: 180, high: 180, sign: -1, measure: "Group sales lost", findingId: "f37" }, { low: 180, high: 180, sign: -1, measure: "The part of the group sales lost that was in Australian Food", findingId: "f36" }] }],
    links: [],
    findings: [
      { id: "f36", kind: "demand", subject: "grocer co", statement: "Grocer Co: The part of the group sales lost, 8 to 13 December, that was in Australian Food.", status: "confirmed", amount: { low: 180, high: 180 }, evidence: [{ quote, publisher: "ASX" }] },
      { id: "f37", kind: "demand", subject: "grocer co", statement: "Grocer Co: Group sales lost, 8 to 13 December.", status: "confirmed", amount: { low: 180, high: 180 }, evidence: [{ quote, publisher: "ASX" }] },
    ],
  };
  const s = settle(graph);
  const f36 = s.findings.find((f) => f.id === "f36");
  assert.equal(f36.amount.low, 140);
  assert.equal(f36.component, true);
  assert.equal(s.findings.find((f) => f.id === "f37").amount.low, 180);
  assert.deepEqual(s.nodes[0].money.map((m) => m.findingId), ["f37"]);
  // The stored record itself is untouched.
  assert.equal(graph.findings[0].amount.low, 180);
  assert.equal(graph.nodes[0].money.length, 2);
});

test("a component whose source failed the check keeps no amount", () => {
  const graph = {
    incidentId: "t-spend2",
    nodes: [{ id: "x co", name: "X Co", kind: "organisation", depth: 0, status: "origin", money: [{ low: 180, high: 180, sign: -1, measure: "The part of the loss in Online Retail", findingId: "f9" }] }],
    links: [],
    findings: [{ id: "f9", kind: "demand", subject: "x co", statement: "X Co: The part of the loss in Online Retail.", status: "confirmed", verification: { failed: true }, amount: { low: 180, high: 180 }, evidence: [{ quote: "Sales fell $180 million with $50 million in Online Retail", publisher: "ASX" }] }],
  };
  const s = settle(graph);
  // A failed source is never promoted: amount null, and nothing left in the money ledger.
  assert.equal(s.findings[0].amount, null);
  assert.equal(s.findings[0].component, true);
  assert.equal(s.nodes[0].money.length, 0);
});

test("the regulator answer is kept for 30 days, and asked for again after that", async () => {
  // Its own date, so that no earlier test has put this question in the in-memory cache.
  const seed = { ...SEED, start: "2026-12-02" };
  const call = (g) => g.calls.find((c) => c.miner?.id === "7040");
  const duties = (g) => g.findings.filter((f) => f.kind === "obligation").map((f) => f.statement).sort();
  const first = await run({}, seed);
  assert.deepEqual([call(first.g).ok, !!call(first.g).reused], [true, false]);
  const second = await run({}, seed, first.g);
  assert.ok(!second.log.some((x) => x.startsWith("34-153-169-35.sslip.io")), "not asked again");
  assert.equal(call(second.g).reused, true, "shown as read earlier, with its call");
  assert.ok(duties(first.g).length > 0);
  assert.deepEqual(duties(second.g), duties(first.g));
  // The date of the first reading is what counts, not the date it was last carried over.
  const old = structuredClone(second.g);
  call(old).readOn = new Date(Date.now() - 31 * 86_400_000).toISOString();
  assert.ok(!call((await run({}, seed, old)).g).reused);
});

test("a question the money limit refused is left out, not a failed call", async () => {
  const original = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url) => {
    sent.push(new URL(url).pathname);
    return json({ miner: { registration_id: 7083, activation_status: "active", min_price_usdc: "10000", validation: [{ routable: true }] } });
  };
  try {
    const inv = new Investigation({ id: "t-money", name: "Solo Co", display: "Solo Co", start: "2026-01-01" }, { limits: { placeLookups: 0, budgetMs: 60000 }, env: { TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24) }, directory: () => false });
    const q = { id: "q0", text: "What was spent?", capability: "spending" };
    const r = await withAllowance({ usd: 0, spent: 0 }, () => inv.call("spending", { organisation: "Solo Co" }, q));
    assert.equal(r.skipped, "money");
    assert.equal(q.deferred, "money");
    assert.deepEqual([inv.calls.length, inv.callCount], [0, 0]);
    assert.ok(!sent.some((p) => p.startsWith("/engine/ask/")), "nothing paid was sent");
  } finally {
    globalThis.fetch = original;
  }
});
