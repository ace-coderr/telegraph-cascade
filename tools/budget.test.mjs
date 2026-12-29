// SPDX-License-Identifier: Apache-2.0
// Every path that can pay a miner draws on one daily count in Blob storage. Gaps found by onchaindc.
// Keys here are fake and every request is answered locally: nothing is paid.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Readable } from "node:stream";

// A stand-in for Blob storage. Every operation takes a moment, so that requests overlap as they do on a server.
const files = new Map();
const writes = [];
let tag = 0;
let between = null;
const moment = () => new Promise((r) => setTimeout(r, Math.random() * 3));
globalThis.budgetBlob = {
  get: async (name) => {
    await moment();
    const f = files.get(name);
    return f ? { statusCode: 200, stream: new Response(f.body).body, blob: { etag: f.etag } } : null;
  },
  head: async (name) => {
    if (between) between(name);
    await moment();
    return { etag: files.get(name)?.etag };
  },
  put: async (name, body, opts) => {
    await moment();
    const f = files.get(name);
    if (f && !opts.allowOverwrite) throw Error("exists");
    if (opts.ifMatch && f?.etag !== opts.ifMatch) throw Error("precondition failed");
    files.set(name, { body, etag: `"${++tag}"` });
    writes.push({ name, value: JSON.parse(body) });
  },
};
const fake = "data:text/javascript,export const get=(...a)=>globalThis.budgetBlob.get(...a);export const put=(...a)=>globalThis.budgetBlob.put(...a);export const head=(...a)=>globalThis.budgetBlob.head(...a)";
registerHooks({
  resolve: (spec, context, next) => {
    if (spec === "@vercel/blob") return { url: fake, shortCircuit: true };
    // A copy of budget.js gets its own copy of blob.js, so it takes no turns with the others: another instance.
    const copy = context.parentURL?.match(/\?copy=\d+$/)?.[0];
    if (copy && spec === "./blob.js") return { url: new URL(spec, context.parentURL).href + copy, shortCircuit: true };
    return next(spec, context);
  },
});
// The amount kept for the daily job is off here and tested on its own below. The sums are worked out for a limit of 1.00.
const env = { CASCADE_DAILY_LIMIT_USD: "1", BLOB_READ_WRITE_TOKEN: "local-test-only", TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24), CASCADE_JOB_RESERVE_USD: "0" };
const { CASCADE_JOB_RESERVE_USD: _off, ...held } = env;
const day = () => new Date().toISOString().slice(0, 10);
const count = () => JSON.parse(files.get(`cascade/spend/${day()}.json`)?.body || '{"usd":0,"runs":0}');
const clear = () => (files.clear(), (writes.length = 0));
const instance = (n) => import(`../api/_lib/budget.js?copy=${n}`);
const { allowanceLeft } = await import("../api/_lib/telegraph.js");

test("Forty requests at once on four instances stay inside the day's limit", async () => {
  clear();
  const all = await Promise.all([1, 2, 3, 4].map(instance));
  let ran = 0;
  await Promise.all(
    // Each run stays open while the others ask, so none of its money is back yet.
    Array.from({ length: 40 }, (_, i) => all[i % 4].withBudget(0.3, async () => (ran++, new Promise((r) => setTimeout(r, 2500))), env)),
  );
  assert.equal(ran, 3, "three runs of 0.30 fit in 1.00");
  assert.ok(writes.every((w) => w.value.usd <= 1), "no saved total passes the limit");
  assert.equal(count().usd, 0, "nothing was paid, so everything is given back");
  assert.equal(count().runs, 3);
});

test("A day has a fixed number of paid runs, however small", async () => {
  clear();
  const { withBudget, MAX_RESERVATIONS } = await instance(5);
  const done = await Promise.all(Array.from({ length: 30 }, () => withBudget(0.01, async () => moment(), env)));
  assert.equal(done.filter((d) => d.ran).length, MAX_RESERVATIONS);
  assert.ok(writes.length <= MAX_RESERVATIONS * 2, "refused requests write nothing");
});

test("A write that lands between reading the total and its ETag is not overwritten", async () => {
  clear();
  const { withBudget } = await instance(6);
  const name = `cascade/spend/${day()}.json`;
  files.set(name, { body: JSON.stringify({ usd: 0.2, runs: 1, mcp: { usd: 0, runs: 0 } }), etag: '"a"' });
  // The second ETag request is the one after the text was read.
  let asked = 0;
  between = () => {
    if (++asked !== 2) return;
    between = null;
    files.set(name, { body: JSON.stringify({ usd: 0.7, runs: 2, mcp: { usd: 0, runs: 0 } }), etag: '"b"' });
  };
  const done = await withBudget(0.5, async () => {}, env);
  assert.equal(done.ran, false);
  assert.equal(count().usd, 0.7);
});

test("What a run spends stays counted, and the rest is given back", async () => {
  clear();
  const { withBudget } = await instance(7);
  const { ask } = await import("../api/_lib/telegraph.js");
  const real = globalThis.fetch;
  globalThis.fetch = async (url) =>
    new Response(String(url).includes("/engine/") ? JSON.stringify({ result: { result: { ok: 1 }, cost_usd: 0.01 } }) : "{}", { headers: { "content-type": "application/json" } });
  try {
    await withBudget(0.3, () => ask({ id: "1", slug: "a-miner", method: "GET", endpoint: "/x" }, {}, { env, useCache: false }), env);
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(count().usd, 0.01);
  let seen;
  await withBudget(1_000, async () => (seen = allowanceLeft()), env, { upTo: true });
  assert.equal(seen, 0.99, "the daily job takes what is left");
  assert.equal(count().usd, 0.01);
});

test("MCP cannot use more than its share, and the website still runs", async () => {
  clear();
  const { withBudget } = await instance(8);
  const mcp = await Promise.all(Array.from({ length: 20 }, () => withBudget(0.1, async () => moment(), env, { share: "mcp" })));
  assert.equal(mcp.filter((d) => d.ran).length, 2);
  assert.match(mcp.find((d) => !d.ran).message, /MCP may use 0\.25/);
  assert.equal((await withBudget(0.5, async () => {}, env)).ran, true);
  assert.ok(count().runs <= 3);
});

test("Visitors and MCP cannot use the money kept for the daily job", async () => {
  clear();
  const all = await Promise.all([9, 10, 11, 12].map(instance));
  const done = await Promise.all(
    Array.from({ length: 40 }, (_, i) => all[i % 4].withBudget(0.1, () => new Promise((r) => setTimeout(r, 2500)), held, i % 5 ? {} : { share: "mcp" })),
  );
  assert.ok(done.filter((d) => d.ran).length <= 6, "0.60 is open before the job");
  assert.ok(writes.every((w) => w.value.usd <= 0.6 + 1e-9), "no saved total reaches into the kept 0.40");
  assert.match(done.find((d) => !d.ran).message, /kept for the daily job|MCP/);
  let seen;
  const job = await all[0].withBudget(1_000, async () => (seen = allowanceLeft()), held, { upTo: true, job: true });
  assert.equal(job.ran, true);
  assert.ok(seen >= 0.4, `the job has at least 0.40, and had ${seen}`);
  assert.equal(count().job, true);
  // Once the job has run, what it did not use is open to everyone.
  assert.equal((await all[1].withBudget(0.9, async () => {}, held)).ran, true);
});

test("Many small requests cannot take the daily job's run", async () => {
  clear();
  const { withBudget, MAX_RESERVATIONS } = await instance(13);
  const done = await Promise.all(Array.from({ length: 30 }, () => withBudget(0.01, async () => moment(), held)));
  assert.equal(done.filter((d) => d.ran).length, MAX_RESERVATIONS - 1);
  assert.equal((await withBudget(1_000, async () => {}, held, { upTo: true, job: true })).ran, true);
});

test("With the day's money gone, no endpoint, MCP tool or daily job sends a paid request", async () => {
  clear();
  files.set(`cascade/spend/${day()}.json`, { body: JSON.stringify({ usd: 1, runs: 2, mcp: { usd: 0, runs: 0 } }), etag: '"full"' });
  Object.assign(process.env, env, { CRON_SECRET: "test-only", CASCADE_DAILY_LIVE_RUNS: "3" });
  const real = globalThis.fetch;
  const paidRequests = [];
  globalThis.fetch = async (url) => {
    if (/\/engine\//.test(String(url))) paidRequests.push(String(url));
    return new Response("{}", { headers: { "content-type": "application/json" } });
  };
  const call = async (handler, req) => {
    let body = "";
    const res = { statusCode: 200, setHeader() {}, write: (s) => (body += s), end: (s) => (body += s || "") };
    const chunks = req.body ? [Buffer.from(JSON.stringify(req.body))] : [];
    await handler(Object.assign(Readable.from(chunks), { headers: {}, url: "/api/x", ...req, body: undefined }), res);
    return { status: res.statusCode, body };
  };
  const post = (url, body) => ({ method: "POST", url, body });
  try {
    const load = async (name) => (await import(`../api/${name}.js`)).default;
    const asked = [
      ["investigate", post("/api/investigate", { incidentId: "au-woolworths-dc" })],
      ["footprint", post("/api/footprint", { domain: "example.com.au" })],
      ["detonate", post("/api/detonate", { target: "Telstra" })],
    ];
    for (const [name, req] of asked) {
      const r = await call(await load(name), req);
      assert.equal(r.status, 429, name);
      assert.match(r.body, /spending limit/, name);
    }
    const live = await call(await load("cascade"), { method: "GET", url: "/api/cascade?id=au-woolworths-dc&live=1" });
    assert.match(live.body, /spending limit/);
    const mcp = await load("mcp");
    for (const [name, args] of [
      ["cascade_run_investigation", { incidentId: "au-woolworths-dc" }],
      ["cascade_investigate", { incidentId: "au-woolworths-dc" }],
      ["cascade_footprint", { domain: "example.com.au" }],
      ["cascade_detonate", { target: "Telstra" }],
    ]) {
      const r = await call(mcp, post("/api/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }));
      assert.match(r.body, /spending limit|MCP may use/, name);
    }
    const job = await call(await load("signals"), { method: "GET", url: "/api/signals?run=1", headers: { authorization: "Bearer test-only" } });
    assert.match(job.body, /skipped/);
    assert.deepEqual(paidRequests, []);
  } finally {
    globalThis.fetch = real;
    for (const k of ["TELEGRAPH_API_KEY", "BLOB_READ_WRITE_TOKEN", "CRON_SECRET"]) delete process.env[k];
  }
});

test("The port and contract requests are inside the shared allowance", async () => {
  const { detonate } = await import("../api/_lib/detonate.js");
  const { withAllowance } = await import("../api/_lib/telegraph.js");
  const real = globalThis.fetch;
  const paidRequests = [];
  globalThis.fetch = async (url) => {
    if (/\/engine\//.test(String(url))) paidRequests.push(String(url));
    return new Response("{}", { headers: { "content-type": "application/json" } });
  };
  try {
    const run = () => detonate({ target: "infra:port-of-melbourne", env: { TELEGRAPH_API_KEY: env.TELEGRAPH_API_KEY } });
    const bare = await run();
    assert.equal(paidRequests.length, 0);
    assert.ok(bare.calls.every((c) => /No spending allowance/.test(c.error)));
    await withAllowance({ usd: 0.05, spent: 0 }, run);
    assert.ok(paidRequests.length > 0 && paidRequests.length <= 5);
  } finally {
    globalThis.fetch = real;
  }
});

test("The daily job passes over maps that do not fit, and every map gets its turn", async () => {
  const { runCycle } = await import("../api/_lib/cycle.js");
  const { turnOrder, latest } = await import("../api/_lib/store.js");
  const { runEstimate } = await import("../api/_lib/budget.js");
  const { withAllowance } = await import("../api/_lib/telegraph.js");
  const { INCIDENTS } = await import("../api/_lib/records.js");
  const ids = INCIDENTS.map((i) => i.id);
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { headers: { "content-type": "application/json" } });
  const run = async (usd, d) => (await withAllowance({ usd, spent: 0 }, () => runCycle({ env: {}, now: d * 86_400_000 }))).log;
  const taken = (log) => log.filter((l) => ["kept", "investigate"].includes(l.step) && ids.includes(l.id)).map((l) => l.id);
  try {
    const none = await run(0.01, 1);
    assert.ok(none.some((l) => l.step === "skipped"));
    assert.deepEqual(taken(none), []);
    const [first] = await turnOrder(ids);
    assert.ok(runEstimate(await latest(first)) > 0.2, "the map that has waited longest is a large one");
    // 0.20 covers only small maps: the large one is passed over and keeps its place.
    assert.ok(!taken(await run(0.2, 2)).includes(first));
    assert.equal((await turnOrder(ids))[0], first);
    const seen = taken(await run(100, 3));
    assert.equal(seen[0], first);
    assert.ok((await turnOrder(ids)).indexOf(first) >= ids.length - 2, "and then waits behind the others");
    for (let d = 4; d <= 7; d++) seen.push(...taken(await run(100, d)));
    assert.equal(new Set(seen).size, ids.length, "every map had a turn");
  } finally {
    globalThis.fetch = real;
  }
});

test("Small spends cannot take what the map whose turn it is may need", async () => {
  clear();
  const { withBudget, jobReserve, runEstimate } = await instance(20);
  const { turnOrder, latest } = await import("../api/_lib/store.js");
  const { INCIDENTS } = await import("../api/_lib/records.js");
  const [first] = await turnOrder(INCIDENTS.map((i) => i.id));
  const need = runEstimate(await latest(first));
  const kept = await jobReserve(held);
  assert.equal(kept, Math.min(Math.max(0.4, need), 0.75));
  const over = await withBudget(Math.round((1 - kept + 0.01) * 100) / 100, async () => {}, held);
  assert.equal(over.ran, false);
  assert.match(over.message, new RegExp(`${kept.toFixed(2)} of it is kept`));
  let seen;
  await withBudget(1_000, async () => (seen = allowanceLeft()), held, { upTo: true, job: true });
  assert.ok(seen >= need, `the job has ${seen} for a map that may need ${need}`);
});

test("A visitor may ask about their own situation six times a day, and others are not affected", async () => {
  clear();
  const { withBudget, VISITOR_SITUATIONS, WRITES } = await instance(40);
  const ask = (visitor) => withBudget(0.06, async () => moment(), env, { visitor, writes: WRITES.situation });
  const mine = [];
  assert.equal(VISITOR_SITUATIONS, 6);
  for (let i = 0; i < VISITOR_SITUATIONS + 2; i++) mine.push(await ask("aaaa"));
  assert.equal(mine.filter((d) => d.ran).length, VISITOR_SITUATIONS);
  assert.match(mine.at(-1).message, /6 runs of your own situation for today, the limit for one visitor/);
  assert.equal((await ask("bbbb")).ran, true);
  // Other paid requests, such as the storm risk read for the same visit, are not counted against the visitor.
  assert.equal((await withBudget(0.02, async () => moment(), env)).ran, true);
  assert.deepEqual(count().visitors, { aaaa: 6, bbbb: 1 });
});

test("A refused run says which limit was reached", async () => {
  clear();
  const { withBudget, MAX_RESERVATIONS, MONTH_WRITES } = await instance(51);
  const today = day();
  const at = (state) => files.set(`cascade/spend/${today}.json`, { body: JSON.stringify({ usd: 0, runs: 0, before: 0, writes: 0, mcp: { usd: 0, runs: 0 }, ...state }), etag: `"${Math.random()}"` });
  const why = async (usd) => (await withBudget(usd, async () => moment(), env, {})).message;
  at({ runs: MAX_RESERVATIONS });
  assert.match(await why(0.02), /site's limit of 30 paid runs a day, for all visitors together/);
  at({ usd: 1 });
  assert.match(await why(0.03), /site's daily spending limit is 1\.00 test USDC for all visitors together/);
  at({ before: MONTH_WRITES });
  assert.match(await why(0.04), /site's monthly storage limit/);
});

test("A month's storage writes have a ceiling that the daily job is not held to", async () => {
  clear();
  const { withBudget, MONTH_WRITES, WRITES, MAX_RESERVATIONS } = await instance(41);
  assert.ok(MONTH_WRITES + 31 * 20 < 2000, "with the daily job's writes, inside Blob's free 2,000");
  assert.equal(MAX_RESERVATIONS, 30);
  const today = day();
  if (today.endsWith("-01")) return;
  // The last day with a count carries the month's writes up to it.
  files.set(`cascade/spend/${today.slice(0, 8)}01.json`, { body: JSON.stringify({ usd: 0, runs: 9, before: 0, writes: MONTH_WRITES - 5, mcp: { usd: 0, runs: 0 } }), etag: '"first"' });
  const ask = async (writes) => (await withBudget(0.02, async () => moment(), env, { writes })).ran;
  if (today.endsWith("-02") || !today.endsWith("-01")) {
    assert.equal(await ask(WRITES.situation), true);
    assert.equal(count().before, MONTH_WRITES - 5);
    assert.equal(await ask(WRITES.situation), false, "four more would pass the ceiling");
    assert.equal((await withBudget(1, async () => {}, held, { upTo: true, job: true })).ran, true);
  }
});

test("Unset, the day limit is 1.50 test USDC and the daily job takes 1.00 of it at most", async () => {
  const { config } = await import("../api/_lib/telegraph.js");
  const { JOB_MOST, withBudget } = await instance(42);
  assert.equal(config({}).dailyLimitUsd, 1.5);
  clear();
  let seen;
  const { CASCADE_DAILY_LIMIT_USD: _limit, ...unset } = env;
  await withBudget(JOB_MOST, async () => (seen = allowanceLeft()), unset, { upTo: true, job: true });
  assert.equal(seen, 1);
  assert.equal((await withBudget(0.5, async () => new Promise((r) => setTimeout(r, 5)), unset)).ran, true);
});

test("Answers to a follow-up do not use one of a visitor's six runs, and still cost money", async () => {
  clear();
  const { withBudget, VISITOR_SITUATIONS, FOLLOW_UPS, WRITES } = await instance(43);
  const ask = (followUp) =>
    withBudget(0.06, async () => moment(), env, { visitor: "aaaa", followUp, writes: WRITES.situation });
  for (let i = 0; i < VISITOR_SITUATIONS; i++) assert.equal((await ask(null)).ran, true);
  assert.match((await ask(null)).message, /6 runs of your own situation/);
  for (let i = 0; i < FOLLOW_UPS; i++) assert.equal((await ask("first-question")).ran, true, `follow-up ${i + 1}`);
  const last = await ask("first-question");
  assert.equal(last.ran, false, "one question cannot be followed up for ever");
  assert.match(last.message, /has also had its 3 rounds of follow-up answers/);
  assert.deepEqual(count().visitors, { aaaa: VISITOR_SITUATIONS });
  assert.equal(count().runs, VISITOR_SITUATIONS + FOLLOW_UPS, "each is still a paid run of the day");
});

test("A run with no readable answer does not use one of a visitor's six, twice a day at most, and its money is still counted", async () => {
  clear();
  const { withBudget, VISITOR_SITUATIONS, FREE_RETRIES, WRITES } = await instance(50);
  const { ask } = await import("../api/_lib/telegraph.js");
  const { MINERS } = await import("../api/_lib/capabilities.js");
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => {
    const id = /\/api\/miners\/(\d+)/.exec(String(u))?.[1];
    const body = id ? { miner: { registration_id: Number(id), activation_status: "active", min_price_usdc: "10000" } } : { result: { answer: "not readable" }, cost_usd: 0.01 };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  let sent = 0;
  const run = (visitor, ok) =>
    withBudget(
      0.06,
      async () => {
        await ask(MINERS.general, { model: "gemini-router", messages: [{ role: "user", content: `question ${sent++}` }] }, { env });
        return { ok };
      },
      env,
      { visitor, writes: WRITES.situation, unanswered: (found) => !found.ok },
    );
  try {
    const failed = [];
    const most = VISITOR_SITUATIONS + FREE_RETRIES;
    for (let i = 0; i < most + 3; i++) failed.push(await run("aaaa", false));
    assert.equal(FREE_RETRIES, 2);
    assert.equal(failed.filter((d) => d.ran).length, most, "no retrying without end");
    assert.match(failed[most].message, /6 runs of your own situation/);
    assert.equal(count().visitors.aaaa, VISITOR_SITUATIONS);
    assert.equal(count().runs, most);
    assert.equal(count().usd, most / 100, "every paid call is in the day's money, freed or not");
    // An answered run always counts. One that throws is treated as unanswered.
    await run("bbbb", true);
    assert.equal(count().visitors.bbbb, 1);
    await assert.rejects(withBudget(0.06, async () => Promise.reject(Error("down")), env, { visitor: "cccc", unanswered: (found) => !found.ok }));
    assert.equal(count().visitors.cccc, 0);
  } finally {
    globalThis.fetch = real;
  }
});

test("The page says the same daily limit the server holds to, from one place", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
  const { VISITOR_SITUATIONS } = await import("../public/core.js");
  assert.equal((await import("../api/_lib/budget.js")).VISITOR_SITUATIONS, VISITOR_SITUATIONS);
  const page = read("../public/app.js");
  assert.match(page, /up to \$\{VISITOR_SITUATIONS\} times a day/);
  assert.match(page, /does not use up one of your \$\{VISITOR_SITUATIONS\}\./);
  // No page writes the number out by hand, and the setup guide, which does, agrees with it.
  for (const p of ["../public/app.js", "../public/index.html", "../public/panels.js", "../public/next.js"]) assert.doesNotMatch(read(p), /one of your \d|\d (times|runs) a day/, p);
  const word = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][VISITOR_SITUATIONS];
  assert.match(read("../docs/TELEGRAPH_SETUP.md"), new RegExp(`own situation ${word} times a day`));
});
