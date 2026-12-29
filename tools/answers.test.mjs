// SPDX-License-Identifier: Apache-2.0
// Who answered what: nothing is lost or credited to the wrong provider, and a missing score is said, not guessed.
import test from "node:test";
import assert from "node:assert/strict";
import { answersBy, unanswered, testWords, isPublicData, onceEach, receiptSummary, receiptIntentNote, noReceiptsNote, providerTitle } from "../public/answers.js";
import { loadCascades } from "../api/_lib/detonate.js";

test("on every saved map, each call and each fact it gave appears once, under the provider that gave it", () => {
  const maps = loadCascades();
  assert.ok(maps.length > 5);
  for (const g of maps) {
    const rows = answersBy(g);
    const calls = onceEach(g.calls).filter((c) => !isPublicData(c));
    assert.equal(rows.reduce((n, p) => n + p.calls, 0), calls.length, g.incidentId);
    const ids = new Set(calls.map((c) => c.id));
    assert.equal(rows.flatMap((p) => p.asked).flatMap((a) => a.facts).length, g.findings.filter((f) => ids.has(f.callId)).length, g.incidentId);
    for (const p of rows) for (const a of p.asked) assert.ok(a.question, `${g.incidentId}: ${p.name} has a call with no question`);
  }
});
test("an answer shared by two providers is credited to neither, and a failed call has no answer", () => {
  const g = { calls: [{ id: "a", ok: true, question: "Q", miner: { slug: "one" } }, { id: "b", ok: true, question: "Q", miner: { slug: "two" } }, { id: "c", ok: false, error: "timed out", question: "R", miner: { slug: "one" } }], questions: [{ callIds: ["a", "b"], answer: "both" }, { callIds: ["c"], answer: "stale" }], findings: [] };
  const [one, two] = answersBy(g);
  assert.deepEqual([one.asked[0].answer, two.asked[0].answer, one.asked[1].answer, one.asked[1].error], [null, null, null, "timed out"]);
  assert.deepEqual([one.ok, one.calls], [1, 2]);
});
test("questions nobody took are listed, answered ones are not", () => {
  assert.deepEqual(unanswered({ questions: [{ status: "open", text: "x" }, { status: "answered", text: "y", callIds: ["a"] }] }), ["x"]);
});
test("test results are told as Telegraph recorded them on 28 December", () => {
  const v = (state, passed, graded, intent_id = "I") => ({ validation: [{ intent_id, state, passed, graded }] });
  assert.match(testWords(v("approved", 3, 5), ["I"])[0], /5 questions .* it passed 3/);
  assert.match(testWords(v("inconclusive", 0, 0), ["I"])[0], /no score/);
  assert.match(testWords(v("not_queued"), ["I"])[0], /has not tested/);
  assert.match(testWords(v("approved", 5, 5, "OTHER"), ["I"])[0], /shows no test/);
  assert.match(testWords(null)[0], /shows no test/);
});
test("a call saved twice, as in the Woolworths map, is counted once", () => {
  const c = { id: "a", ok: true, question: "Q", miner: { slug: "one" } };
  assert.equal(answersBy({ calls: [c, { ...c }], questions: [], findings: [] })[0].calls, 1);
});
test("receipt summary, mismatched intent note, plain provider title and no-receipts map note", () => {
  // 1. Plain receipt line beside receipt link
  assert.equal(receiptSummary({ costUsd: 0.01, receipt: { epoch_id: 293 } }), "Paid 0.01 test USDC · Epoch 293");
  assert.equal(receiptSummary({ receipt: { amount_uusdc: "10000", epoch_id: 300 } }), "Paid 0.01 test USDC · Epoch 300");
  assert.equal(receiptSummary({ telegraphEpoch: 293 }), "Epoch 293");
  assert.equal(receiptSummary({}), "");

  // 2. Short note only when a receipt's registered Intent differs from the question
  assert.match(receiptIntentNote("DNS_RECORD_LOOKUP_GENERAL", "Which organisations does Woolworths Group buy from or supply?"), /DNS_RECORD_LOOKUP_GENERAL/);
  assert.equal(receiptIntentNote("DNS_RECORD_LOOKUP_GENERAL", "Which infrastructure providers appear in public DNS for woolworths.com.au?"), null);
  assert.equal(receiptIntentNote("STOCK_PRICE_ASX_EQUITY", "What is the current WOW share price on the ASX?"), null);
  assert.match(receiptIntentNote("STOCK_PRICE_ASX_EQUITY", "Which SOCI Act reporting duties apply to a supermarket?"), /STOCK_PRICE_ASX_EQUITY/);

  // 3. Plain provider name first, slug underneath
  assert.equal(providerTitle({ name: "osuwon-footing", id: "7039", title: "Osuwon Footing" }, []), "Osuwon Footing");
  assert.equal(providerTitle({ name: "spillway", id: "7083", title: null }, [{ id: "7083", slug: "spillway", name: "Spillway Research Synthesis" }]), "Spillway Research Synthesis");
  assert.equal(providerTitle({ name: "custom-source", id: null, title: null }, []), "custom-source");

  // 4. Note on maps with no receipts yet (explains why, without promising a date)
  const noRec = noReceiptsNote({ calls: [{ id: "1", transport: "direct-endpoint", miner: { slug: "osuwon-footing" } }] });
  assert.match(noRec, /read directly before Telegraph receipts were turned on/);
  assert.doesNotMatch(noRec, /\b(tomorrow|today|202\d|monday|tuesday|wednesday|thursday|friday|saturday|sunday|hours|days)\b/i);
  assert.equal(noReceiptsNote({ calls: [{ id: "1", transport: "telegraph-key", receiptUrl: "https://devnode.telegraphprotocol.com/v1/blocks/293/deliveries/0xabc", miner: { slug: "osuwon-footing" } }] }), null);
  assert.equal(noReceiptsNote({ calls: [{ id: "1", transport: "public-data", provider: "Yahoo Finance" }] }), null);

  // Answers carry receipt summary and intent note onto each asked item
  const [p] = answersBy({
    calls: [{
      id: "c1",
      ok: true,
      question: "Which organisations does Woolworths Group buy from or supply?",
      intent: "DNS_RECORD_LOOKUP_GENERAL",
      costUsd: 0.01,
      receipt: { epoch_id: 293, receipt_hash: "0xabc" },
      receiptUrl: "https://devnode.telegraphprotocol.com/v1/blocks/293/deliveries/0xabc",
      miner: { id: "7039", slug: "osuwon-footing", name: "Osuwon Footing", builder: "ace-coderr" },
    }],
    questions: [],
    findings: [],
  });
  assert.equal(p.title, "Osuwon Footing");
  assert.equal(p.asked[0].receiptSummary, "Paid 0.01 test USDC · Epoch 293");
  assert.match(p.asked[0].intentNote, /DNS_RECORD_LOOKUP_GENERAL/);
});
