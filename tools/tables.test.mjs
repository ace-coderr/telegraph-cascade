// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// What the official tables say (#7052): reading its answer, its follow-up questions, and a situation run when it
// answers, when it answers badly and when it does not answer at all.
import test from "node:test";
import assert from "node:assert/strict";
import { readTables, tableAnswers, tableText, tablesFor } from "../api/_lib/tables.js";
import { situation, withTableQuestions, VERSION } from "../api/_lib/situation.js";
import { MINERS } from "../api/_lib/capabilities.js";

// A trimmed copy of #7052's real /io/situation answer for "I run a bakery in Adelaide and buy flour from a mill"
// (29 December 2026). Only fields the page reads are kept; the figures are the ones it returned.
const BAKERY = {
  answer: "Bakery product manufacturing: each dollar of sales needs 112.17 cents of other Australian industries' output.",
  understood: { not_understood: [] },
  questions: [],
  activities: [
    {
      you_said: "bakery",
      kind: "your_work",
      kind_note: "ANZSIC06 class 1171 Bread Manufacturing (Factory based) sits inside IOIG 1107 Bakery product manufacturing.",
      industry: { code: "1107", name: "Bakery product manufacturing" },
      what_you_rely_on: {
        per_dollar_total: 1.1217,
        orders: [
          { order: 1, amount: 0.532322, share_of_total_pct: 47.4578, cumulative_pct: 47.4578 },
          { order: 2, amount: 0.302996, share_of_total_pct: 27.0129, cumulative_pct: 74.4707 },
        ],
        stopping_rule: "Orders are followed until a further order adds under 0.5% of the total.",
        top: [{ rank: 1, code: "3301", name: "Wholesale trade", direct_cents_per_dollar: 4.9719, total_cents_per_dollar: 8.2949, indirect_share_pct: 40.0614, hidden: false, strongest_chain: "Wholesale trade -> Bakery product manufacturing: 4.97 cents per dollar" }],
        you_might_not_know: [],
      },
      who_relies_on_you: {
        industries: [{ rank: 1, code: "4501", name: "Food and beverage services", direct_cents_per_dollar: 1.5394, total_cents_per_dollar: 1.6245, indirect_share_pct: 5.24022, hidden: false }],
        buyers: { other_industries_share_pct: 53.2322, final: [{ label: "Households final consumption expenditure", abs_code: "Q1", share_of_output_pct: 57.503 }] },
      },
      imported_inputs: { cents_per_dollar: 11.7677 },
    },
  ],
  services_you_use: [
    {
      you_said: "flour",
      industry: { code: "1106", name: "Grain mill and cereal product manufacturing" },
      what_businesses_like_yours_spend: [{ for: "Bakery product manufacturing", direct_cents_per_dollar: 6.144, total_cents_per_dollar: 6.7391 }],
      if_a_provider_in_it_stops: "Other providers in Grain mill and cereal product manufacturing take on the moved work and can run short of capacity.",
    },
  ],
  watchlist: [],
  sources: [{ name: "ABS Table 5. Industry by industry flow table, 2023-24", url: "https://www.abs.gov.au/statistics/economy/national-accounts/australian-national-accounts-input-output-tables/2023-24/520905500105.xlsx", sha256: "158bb6273b29a12571627a942f73b79b63c69ef9e96d6b2f2b7add64152e516b" }],
};
// #7052's real follow-up questions for "I sell avocados" and "I do flowers" (29 December 2026), and its state question.
const GROW = { id: "grow_or_sell", question: "Do you grow what you sell, or buy it in to sell?", options: ["I grow it", "I buy it in to sell", "Both"], why: "Growing and selling depend on different suppliers." };
const KIND = { id: "activity_kind", question: 'Do you grow or farm, or make or process, or import, wholesale or distribute "flowers"?', options: ["grow or farm", "make or process", "import, wholesale or distribute"] };
const STATE = { id: "state", question: "Which state or territory do you work in?", options: ["New South Wales", "Victoria"] };

const need = (kind, what) => ({ kind, what, who: [], behind: "b", if_lost: "l" });
const chat = (body) => ({ choices: [{ message: { content: JSON.stringify(body) } }] });
const MINER_BODY = { needs: [need("supplies", "flour"), need("power", "ovens")], serves: [need("customers", "locals")] };
const TABLES_HOST = new URL(MINERS.supplyChain.direct).host;

async function withFetch(reply, fn) {
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    asked.push({ u, method: opts?.method || "GET", body: opts?.body });
    const out = await reply(u, opts);
    return out instanceof Response ? out : new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    return { r: await fn(), asked };
  } finally {
    globalThis.fetch = real;
  }
}
// Both AI miners answer; #7052 answers with `tables`, which may be a Response, an object or a thrown error.
const miners = (tables) => (u) => {
  if (u.includes(TABLES_HOST)) {
    if (tables instanceof Error) throw tables;
    return tables;
  }
  return u.includes("omni-chat") ? chat(MINER_BODY) : { answer: JSON.stringify(MINER_BODY) };
};

test("#7052's answer is read into what the page shows, figures in cents, with its sources and standing", () => {
  const t = readTables(BAKERY);
  const w = t.work[0];
  assert.deepEqual(w.industry, { code: "1107", name: "Bakery product manufacturing" });
  assert.equal(w.said, "bakery");
  assert.equal(w.needsPerDollarCents, 112.17);
  assert.deepEqual(w.orders.map((o) => [o.order, o.cents]), [[1, 53.23], [2, 30.3]]);
  assert.equal(w.importsPerDollarCents, 11.7677);
  assert.equal(w.relyOn[0].industry.code, "3301");
  assert.equal(w.reliedOnBy[0].industry.code, "4501");
  assert.equal(w.otherBusinessesPct, 53.2322);
  assert.deepEqual(w.finalBuyers, [{ label: "Households final consumption expenditure", pct: 57.503 }]);
  assert.equal(t.uses[0].industry.code, "1106");
  assert.match(t.uses[0].ifProviderStops, /run short of capacity/);
  assert.match(t.sources[0].url, /^https:\/\/www\.abs\.gov\.au\//);
  assert.match(t.standing, /not facts about your own business/);
  assert.deepEqual(t.questions, []);
});

test("an answer that is not #7052's shape gives nothing, and junk inside one is dropped without throwing", () => {
  for (const d of [null, undefined, "tables", 3, {}, { answer: 3 }, { activities: [] }]) assert.equal(readTables(d), null);
  const t = readTables({ answer: "x", activities: [null, 3, { industry: "1107" }, {}], services_you_use: "flour", sources: [{ name: "a", url: "http://insecure.example/x" }, null], questions: [{ question: 5 }, null] });
  assert.equal(t.work.length, 3, "at most three activities are kept");
  assert.ok(t.work.every((w) => w.industry === null && w.needsPerDollarCents === null && w.orders.length === 0));
  assert.deepEqual(t.uses, []);
  assert.equal(t.sources[0].url, null, "only https sources become links");
  assert.deepEqual(t.questions, []);
});

test("markup and control characters in #7052's text are not passed to the page", () => {
  const t = readTables({ ...BAKERY, answer: "<script>x</script>\u0007ok", activities: [{ ...BAKERY.activities[0], you_said: "<b>bakery</b>" }] });
  assert.doesNotMatch(t.summary, /[<>\u0000-\u001f]/);
  assert.doesNotMatch(t.work[0].said, /[<>]/);
});

test("#7052's own follow-up questions are kept, its state question is left to Cascade, and answers go back to it", () => {
  const t = readTables({ ...BAKERY, questions: [GROW, STATE] });
  assert.deepEqual(t.questions.map((q) => q.id), ["grow_or_sell"]);
  assert.deepEqual(t.questions[0].options, ["I grow it", "I buy it in to sell", "Both"]);

  assert.deepEqual(tableAnswers([{ q: GROW.question, a: "I grow it" }, { q: KIND.question, a: "grow or farm" }, { q: "Which state or territory are you in?", a: "QLD" }]), { grow_or_sell: "I grow it", activity_kind: "grow or farm" });
  assert.deepEqual(tableAnswers([{ q: "Do you deliver?", a: "Yes" }]), {});
  // "What do you sell or do for work?" is answered in the person's own words, which are read with theirs.
  assert.equal(tableText("I do flowers", [{ q: "What do you sell or do for work?", a: "I run a florist shop" }]), "I do flowers. I run a florist shop");
  assert.equal(tableText("I do flowers", [{ q: "Do you deliver?", a: "Yes" }]), "I do flowers");
});

test("#7052's question goes second, after the state when that is missing, and is not asked again once answered", () => {
  const tables = readTables({ ...BAKERY, questions: [GROW] });
  const where = { q: "Which state or territory are you in?", options: ["SA", "VIC"] };
  const theirs = { q: "Do you deliver?", options: ["Yes", "No"], by: "A" };
  assert.deepEqual(withTableQuestions([where, theirs], tables, []).map((x) => x.q), [where.q, GROW.question]);
  assert.deepEqual(withTableQuestions([theirs], tables, ["SA"]).map((x) => x.q), [GROW.question, theirs.q]);
  assert.match(withTableQuestions([theirs], tables, ["SA"])[0].by, /#7052/);
  assert.deepEqual(withTableQuestions([theirs], tables, ["SA"], [{ q: GROW.question, a: "Both" }]), [theirs]);
  assert.deepEqual(withTableQuestions([theirs], null, ["SA"]), [theirs], "no tables, no change");
});

test("the person's words go to #7052 in a POST body, never in its web address", async () => {
  const { r, asked } = await withFetch(() => BAKERY, () => tablesFor({ text: "I run a bakery in Adelaide", answers: [{ q: GROW.question, a: "Both" }], env: {} }));
  assert.equal(r.tables.work[0].industry.code, "1107");
  assert.equal(r.why, null);
  const sent = asked.find((x) => x.u.includes(TABLES_HOST));
  assert.equal(sent.method, "POST");
  assert.doesNotMatch(sent.u, /bakery|Adelaide/i);
  assert.deepEqual(JSON.parse(sent.body), { text: "I run a bakery in Adelaide", grow_or_sell: "Both" });
  assert.equal(r.call.optional, true);
});

test("when #7052 does not answer, or answers badly, there are no tables and the reason is given", async () => {
  const cases = [
    [new Response("Bad gateway", { status: 502 }), "It did not answer"],
    [new Response("no", { status: 500 }), "It did not answer"],
    [new TypeError("fetch failed"), "It did not answer"],
    [new Response("not json", { status: 200, headers: { "content-type": "text/plain" } }), null],
    [{}, "Its answer could not be read"],
    [{ answer: 3 }, "Its answer could not be read"],
  ];
  // Each case has its own words: a usable answer is kept for a day, and a kept one would hide the case.
  for (const [i, [reply, why]] of cases.entries()) {
    const { r } = await withFetch(miners(reply), () => tablesFor({ text: `I run bakery number ${i}`, env: {} }));
    assert.equal(r.tables, null, String(reply));
    if (why) assert.equal(r.why, why, String(reply));
    else assert.ok(r.why, "a reason is always given");
    assert.equal(r.call.optional, true, "#7052 is optional in the record of calls");
  }
});

test("a situation run without #7052 still answers from the two AI services, and says the tables are missing", async () => {
  for (const [i, down] of [new Response("Bad gateway", { status: 502 }), new TypeError("fetch failed")].entries()) {
    const { r } = await withFetch(miners(down), () => situation({ text: `I run a corner bakery, shop ${i}`, env: {} }));
    assert.equal(r.ok, true);
    assert.ok(r.needs.length > 0, "the AI services' needs are still there");
    assert.equal(r.tables, null);
    assert.equal(r.tablesWhy, "It did not answer");
    assert.doesNotMatch(r.note, /input-output figures/, "the note does not speak of tables that are not there");
    assert.ok(r.ask.every((x) => !/#7052/.test(x.by || "")), "no question is credited to #7052");
  }
});

test("a situation run with #7052 carries its tables, its question and its note", async () => {
  const { r } = await withFetch(miners({ ...BAKERY, questions: [GROW, STATE] }), () => situation({ text: "I sell avocados at a market stall", env: {} }));
  assert.equal(r.ok, true);
  assert.equal(r.tables.work[0].industry.code, "1107");
  assert.equal(r.tablesWhy, null);
  assert.ok(r.ask.some((x) => x.q === GROW.question && /#7052/.test(x.by)), "#7052's question is asked");
  assert.ok(!r.ask.some((x) => x.q === STATE.question), "its state question is not");
  assert.match(r.note, /national industry averages from the ABS 2023-24 tables/);
});

test("saved answers from before the tables are not reused, because the answer form was raised", () => {
  assert.match(VERSION, /^7-[a-f0-9]{8}$/);
});
