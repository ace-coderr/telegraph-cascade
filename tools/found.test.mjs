// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// A run that is not saved still says what it found; raw provider errors are never passed on; one DNS answer is not
// called two. No miner is asked: every request is answered here.
import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";

process.env.TELEGRAPH_API_KEY = process.env.TELEGRAPH_PRIVATE_KEY = process.env.BLOB_READ_WRITE_TOKEN = "";
process.env.CASCADE_ALLOW_DIRECT = "1";

const { keepReason } = await import("../api/_lib/guard.js");
const { save, latest } = await import("../api/_lib/store.js");
const { runFindings, runHeadline, runNote, runSummary, foundNothingNew, plainError, settle } = await import("../public/core.js");
const { ask, withAllowance } = await import("../api/_lib/telegraph.js");
const { MINERS } = await import("../api/_lib/capabilities.js");
const { domainExposure } = await import("../api/_lib/footprint.js");
const { plainEvent } = await import("../api/_lib/signals.js");
const cascadeHandler = (await import("../api/cascade.js")).default;
const mcpHandler = (await import("../api/mcp.js")).default;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
async function withFetch(router, run) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, options) => router(new URL(url), options);
  try {
    return await run();
  } finally {
    globalThis.fetch = real;
  }
}

// ---------- 69 good calls and one 403 ----------
const node = (id, name, extra = {}) => ({ id, name, kind: "organisation", status: "confirmed", depth: 1, money: [], ...extra });
const finding = (key, subject, statement) => ({ id: "f_" + key, key, subject, object: "org:origin", kind: "effect", status: "confirmed", statement, evidence: [{ url: `https://example.com/${key}`, publisher: "Example News", publishedAt: "2026-12-20", quote: statement }] });
const graph = (version, nodes, findings, { ok = 70, failed = 0, deferred = 0 } = {}) => ({
  incidentId: "au-test-found",
  version,
  generatedAt: "2026-12-27T00:00:00Z",
  stats: { deferred },
  calls: [
    ...Array.from({ length: ok }, (_, i) => ({ id: "c" + i, ok: true })),
    ...Array.from({ length: failed }, (_, i) => ({ id: "x" + i, ok: false, httpStatus: 403, error: "Refused by Telegraph (HTTP 403)" })),
  ],
  questions: [],
  nodes: [node("org:origin", "Origin Co", { depth: 0, status: "origin" }), ...nodes],
  links: [],
  findings,
});
const a = node("org:a", "Alpha Foods");
const b = node("org:b", "Beta Freight", { money: [{ low: 10, high: 20, findingId: "f_b" }] });
const savedMap = graph("a".repeat(12), [a, b], [finding("a", "org:a", "Alpha Foods was affected."), finding("b", "org:b", "Beta Freight was affected.")]);
const run = graph("b".repeat(12), [a, node("org:c", "Gamma Stores")], [savedMap.findings[0], finding("c", "org:c", "Gamma Stores was affected.")], { ok: 69, failed: 1 });

test("69 good calls and one 403 that would lose an entry: the saved map is unchanged and the findings come back", async () => {
  assert.equal((await save(structuredClone(savedMap))).kept, undefined);
  const before = await latest("au-test-found");
  const r = await save(structuredClone(run));
  assert.match(r.kept.reason, /^The run was incomplete \(1 of 70 source calls failed, 0 questions not reached\) and would have removed or weakened 1 entry/);
  assert.equal(r.entry, null);
  assert.deepEqual(await latest("au-test-found"), before, "the saved map is exactly as it was");

  const found = runFindings(r.kept.map, run, { reason: r.kept.reason });
  assert.equal(runHeadline(found), "69 of 70 checks answered. 1 failed, so the saved map was not replaced. This is what the run found.");
  assert.match(runNote(found), /^From an incomplete run\. Seen only in this visit and not saved\..*does not mean no longer affected/);
  assert.deepEqual(found.newOrganisations.map((n) => n.name), ["Gamma Stores"]);
  assert.deepEqual(found.newFindings.map((f) => [f.statement, f.sources[0].url]), [["Gamma Stores was affected.", "https://example.com/c"]]);
  assert.deepEqual(found.confirmed.map((n) => n.name), ["Alpha Foods"]);
  assert.deepEqual(found.notConfirmed.map((n) => [n.name, n.lacks]), [["Beta Freight", ["entry"]]]);
  assert.doesNotMatch(JSON.stringify(runSummary(found)), /removed|(?<!does not mean )no longer affected/i);
});

test("A weaker status or a lost amount is not confirmed, never a change the run vouches for", () => {
  const next = graph("c", [node("org:a", "Alpha Foods", { status: "documented" }), node("org:b", "Beta Freight")], [], { ok: 2, failed: 1 });
  const found = runFindings(savedMap, next);
  assert.deepEqual(found.statusChanges, []);
  assert.deepEqual(found.notConfirmed.map((n) => [n.name, n.lacks, n.seen]), [["Alpha Foods", ["status"], "documented"], ["Beta Freight", ["amount"], undefined]]);
  const stronger = runFindings(graph("a", [node("org:a", "Alpha Foods", { status: "reported" })], []), graph("b", [a], []));
  assert.deepEqual(stronger.statusChanges.map((c) => [c.name, c.from, c.to]), [["Alpha Foods", "reported", "confirmed"]]);
});

test("Nothing new is said so, with the entries confirmed again", () => {
  const found = runFindings(savedMap, graph("b", [a], [savedMap.findings[0]], { ok: 9, failed: 1, deferred: 2 }));
  assert.ok(foundNothingNew(found));
  assert.deepEqual(found.confirmed.map((n) => n.name), ["Alpha Foods"]);
  assert.equal(runHeadline(found), "9 of 10 checks answered. 1 failed and 2 questions were not reached, so the saved map was not replaced. This is what the run found.");
});

test("A map kept for another reason says that reason", () => {
  const found = runFindings(savedMap, graph("b", [], [], { ok: 4 }), { reason: "The run found fewer than half of the organisations on the saved map." });
  assert.equal(runHeadline(found), "4 of 4 checks answered. The run found fewer than half of the organisations on the saved map, so the saved map was not replaced. This is what the run found.");
  assert.match(runNote(found), /^From a run that was not saved\./);
});

test("A run cut off before its end is marked unfinished, and amounts are not held against it", () => {
  const found = runFindings(savedMap, graph("b", [a, node("org:b", "Beta Freight")], [], { ok: 3 }), { finished: false });
  assert.match(runHeadline(found), /^3 of 3 checks answered\. The run stopped before it finished, so the saved map was not replaced\./);
  assert.match(runNote(found), /^Unfinished run\./);
  assert.deepEqual(found.notConfirmed, []);
});

test("When no source answered, or nothing arrived, there are no findings to show", () => {
  assert.equal(runFindings(savedMap, graph("b", [], [], { ok: 0, failed: 5 })), null);
  assert.equal(runFindings(savedMap, graph("b", [], [], { ok: 0 }), { finished: false }), null);
  assert.match(keepReason(savedMap, graph("b", [], [], { ok: 0, failed: 5 })), /^No source answered/);
});

// ---------- the live stream and MCP, with the real engine ----------
// Every source answers with nothing, except the supplier register, which refuses with a 403.
const refusing = (url) => (url.href.startsWith(MINERS.dependencies.direct) && url.searchParams.get("organisation") ? json({ error: "Forbidden" }, 403) : json({}));
async function call(handler, { method = "GET", url = "/", body = null } = {}) {
  const req = Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { method, url, headers: {} });
  let raw = "";
  const res = { statusCode: 200, setHeader() {}, write: (c) => (raw += c), end: (c = "") => (raw += c) };
  await handler(req, res);
  return raw;
}
const eventsOf = (raw) => raw.split("\n\n").filter(Boolean).map((block) => ({ type: /^event: (.+)$/m.exec(block)[1], data: JSON.parse(/^data: (.+)$/m.exec(block)[1]) }));

test("The live stream sends what a kept run found, and the saved map stays as it was", () =>
  withFetch(refusing, async () => {
    const before = await call(cascadeHandler, { url: "/api/cascade?id=au-woolworths-dc" });
    const events = eventsOf(await call(cascadeHandler, { url: "/api/cascade?id=au-woolworths-dc&live=1" }));
    const result = events.at(-1);
    assert.equal(result.type, "result");
    assert.match(result.data.kept, /^The run was incomplete/);
    const { found } = result.data;
    assert.ok(found.checks.failed >= 1 && found.checks.answered >= 1);
    assert.equal(found.checks.total, found.checks.answered + found.checks.failed);
    assert.ok(found.notConfirmed.some((n) => n.name === "Inghams"), "what this run did not reach is listed as not confirmed");
    assert.ok(found.confirmed.length || found.notConfirmed.length);
    assert.equal(result.data.graph.version, JSON.parse(before).version, "the saved map is what is sent");
    assert.equal(await call(cascadeHandler, { url: "/api/cascade?id=au-woolworths-dc" }), before);
  }));

test("The MCP answer for a kept run carries the same short summary", () =>
  withFetch(refusing, async () => {
    const raw = await call(mcpHandler, { method: "POST", body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "cascade_run_investigation", arguments: { incidentId: "au-woolworths-dc" } } } });
    const answer = JSON.parse(JSON.parse(raw).result.content[0].text);
    assert.match(answer.kept, /^The run was incomplete/);
    assert.equal(answer.change, null);
    assert.match(answer.thisRun.says, /^\d+ of \d+ checks answered\. \d+ failed.*so the saved map was not replaced/);
    assert.match(answer.thisRun.note, /not saved/);
    assert.ok(answer.thisRun.notConfirmedInThisRun.includes("Inghams"));
    assert.deepEqual(Object.keys(runSummary(runFindings(savedMap, run))), Object.keys(answer.thisRun));
  }));

// ---------- raw provider errors ----------
const LITELLM = 'litellm.InternalServerError: Vertex_aiException InternalServerError - {\n  "error": {\n    "code": 500,\n    "message": "Publisher Model projects/acme-prod-48213/locations/us was not found"\n  }\n}\n  File "/app/main.py", line 12';
const SHOWN = "Its own AI provider refused the request (HTTP 500)";
const clean = (value) => assert.doesNotMatch(JSON.stringify(value), /litellm|vertex|acme|48213|main\.py|\\n/i);

test("Plain words are kept, and anything raw becomes one short sentence", () => {
  for (const said of ["Timed out", "fetch failed", "HTTP 500", "Refused by Telegraph (HTTP 429): This API key is limited to 30 requests a minute.", "Refused by our budget: miner price $0.02 exceeds CASCADE_MAX_ASK_USD", "Not sent: Telegraph allows a key 30 requests a minute and none was free in the time this run had", SHOWN])
    assert.equal(plainError(said, 500), said);
  assert.equal(plainError(LITELLM, 500), SHOWN);
  assert.equal(plainError(`Telegraph could not answer (HTTP 500): ${LITELLM.slice(0, 240)}`), SHOWN);
  // Without an AI provider in the error, none is blamed.
  assert.equal(plainError('{"detail":"upstream","request_id":"8f14e45f-ceea-467f-a0e6-1234567890ab"}', 502), "The provider returned an error (HTTP 502)");
  assert.equal(plainError("Refused by Telegraph (HTTP 403): account acct_99887766 is blocked"), "Refused by Telegraph (HTTP 403)");
  assert.equal(plainError("TypeError: Cannot read properties of undefined"), "The provider returned an error");
  assert.equal(plainError("Quota exceeded for project 994411223344", 429), "The provider returned an error (HTTP 429)");
});

test("Every miner's error is made plain where the call is recorded", async () => {
  const miner = { id: "6274", slug: "openai", name: "General", intent: "CHAT", endpoint: "/chat", method: "POST", direct: "https://general.example/chat" };
  const keyed = { TELEGRAPH_API_KEY: "tgk_" + "f".repeat(24), TELEGRAPH_URL: "https://node.example", TELEGRAPH_API_URL: "https://engine.example" };
  const answers = [
    [keyed, () => json({ statusCode: 500, message: LITELLM }, 500), SHOWN],
    [keyed, () => json({ error: { code: 500, message: LITELLM } }, 500), SHOWN],
    [keyed, () => new Response(LITELLM, { status: 500 }), SHOWN],
    [{}, () => json({ error: LITELLM }, 500), SHOWN],
    [{}, () => json({ status: "unavailable", error: LITELLM }), "Its own AI provider refused the request"],
    [{}, () => json({ status: "unavailable", error: { detail: "projects/acme-prod-48213" } }), "Source unavailable"],
  ];
  for (const [i, [env, answer, shown]] of answers.entries()) {
    const router = (url) => (url.pathname.startsWith("/api/") ? json({}) : answer());
    const r = await withFetch(router, () => withAllowance({ usd: 1, spent: 0 }, () => ask(miner, { n: i }, { env, useCache: false })));
    assert.equal(r.provenance.error, shown, String(i));
    clean(r.provenance);
  }
});

test("Errors saved by earlier runs are made plain when they are read", () => {
  const old = graph("b", [a], [], { ok: 1 });
  old.calls.push({ id: "old", ok: false, httpStatus: 500, error: `Telegraph could not answer (HTTP 500): ${LITELLM}`, fallbackReason: LITELLM, warnings: [LITELLM] });
  old.questions.push({ id: "q1", status: "failed", text: "Asked?", callIds: ["old"], answer: LITELLM.slice(0, 200) }, { id: "q2", status: "answered", text: "And?", answer: "3 provider uses, 1 shared" });
  old.findings.push({ ...finding("d", "org:a", "Alpha Foods uses Akamai."), verification: { status: "not-checked", result: `Not checked: ${LITELLM}` } });
  const read = settle(old);
  clean(read);
  assert.equal(read.calls.at(-1).error, SHOWN);
  assert.equal(read.questions[0].answer, SHOWN);
  assert.equal(read.questions[1].answer, "3 provider uses, 1 shared");
  assert.equal(read.findings.at(-1).verification.result, "Not checked: Its own AI provider refused the request", "no status was saved for it, so none is named");

  const events = plainEvent([{ failed: LITELLM, summary: `Notice: not checked. ${LITELLM}. Open the notice to read it.`, previous: `Notice: not checked. ${LITELLM}`, consensus: { providers: [{ error: LITELLM }] } }]);
  clean(events);
  assert.equal(events[0].summary, "Notice: not checked. Its own AI provider refused the request. Open the notice to read it.");
});

// ---------- the DNS line ----------
test("Two outside lookups are claimed only when both answered", async () => {
  const ns = () => json({ domain: "shop.example.com.au", record_type: "NS", has_record: true, dns_status: 0, resolver: "dns.google", values: ["a1-20.akam.net."] });
  const enrich = () => json({ domain: "shop.example.com.au", checked_at: "2026-12-28T00:00:00Z", shared_infrastructure: [{ vendor: "Shopify", category: "saas", evidence: "HTTP header: x-shopid" }] });
  const slow = () => {
    throw Object.assign(Error("Timed out"), { name: "TimeoutError" });
  };
  const note = async (domain, first, second) =>
    (await withFetch((url) => (url.host === "countersign.ink" ? first() : url.host.startsWith("skyclaim") ? second() : json({})), () => domainExposure({ domain, cascades: [], env: {} }))).dns.note;
  const one = /^Checked live: one outside lookup answered and the other did not\./;
  assert.match(await note("both.example.com.au", enrich, ns), /^Checked live with two outside lookups\./);
  for (const got of [await note("slow-enrich.example.com.au", slow, ns), await note("slow-dns.example.com.au", enrich, slow)]) {
    assert.match(got, one);
    assert.doesNotMatch(got, /two/);
  }
  assert.match(await note("neither.example.com.au", slow, slow), /^Neither domain check answered/);
});
