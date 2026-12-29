// SPDX-License-Identifier: Apache-2.0
// Live runs are capped, and visits must not spend the free plan's storage operations.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// A stand-in for Blob storage that counts what each request would cost.
const files = new Map();
const ops = { get: 0, cachedGet: 0, head: 0, put: 0 };
let tag = 0;
let broken = false;
globalThis.testBlob = {
  get: async (name, opts = {}) => {
    ops[opts.useCache ? "cachedGet" : "get"]++;
    if (broken) throw Error("503");
    const f = files.get(name);
    return f ? { statusCode: 200, stream: new Response(f.body).body, blob: { etag: f.etag } } : null;
  },
  head: async (name) => (ops.head++, { etag: files.get(name)?.etag }),
  put: async (name, body, opts) => {
    ops.put++;
    const f = files.get(name);
    if (f && !opts.allowOverwrite) throw Error("exists");
    if (opts.ifMatch && f?.etag !== opts.ifMatch) throw Error("precondition failed");
    files.set(name, { body, etag: `"${++tag}"` });
  },
};
const fake = "data:text/javascript,export const get=(...a)=>globalThis.testBlob.get(...a);export const put=(...a)=>globalThis.testBlob.put(...a);export const head=(...a)=>globalThis.testBlob.head(...a)";
registerHooks({ resolve: (spec, context, next) => (spec === "@vercel/blob" ? { url: fake, shortCircuit: true } : next(spec, context)) });
process.env.BLOB_READ_WRITE_TOKEN = "local-test-only";

const { takeRun, liveLimits } = await import("../api/_lib/limits.js");
const { index } = await import("../api/cascade.js");
const { latest, save } = await import("../api/_lib/store.js");

const visitor = (ip) => ({ headers: { "x-real-ip": ip } });
const env = { BLOB_READ_WRITE_TOKEN: "local-test-only", CASCADE_DAILY_LIVE_RUNS: "3", CASCADE_VISITOR_LIVE_RUNS: "2" };

test("Live runs are capped per visitor and per day", async () => {
  assert.deepEqual(liveLimits({}), { daily: 3, visitor: 2 });
  assert.equal((await takeRun(visitor("203.0.113.1"), env)).ok, true);
  assert.equal((await takeRun(visitor("203.0.113.1"), env)).ok, true);
  assert.match((await takeRun(visitor("203.0.113.1"), env)).message, /your 2 live runs/);
  assert.equal((await takeRun(visitor("203.0.113.2"), env)).ok, true);
  assert.match((await takeRun(visitor("203.0.113.3"), env)).message, /limit of 3 live runs/);
  assert.ok([...files.keys()].some((k) => k.startsWith("cascade/usage/")));
  assert.ok(![...files.values()].some((f) => f.body.includes("203.0.113")), "no address is stored");
  const reads = ops.get;
  for (let i = 0; i < 20; i++) await takeRun(visitor(`203.0.113.${50 + i}`), env);
  assert.equal(ops.get, reads, "attempts after the daily limit cost no storage reads");
});

test("A count that cannot be kept refuses the run", async () => {
  broken = true;
  // A higher limit, so that nothing remembered from the test above answers for storage.
  assert.match((await takeRun(visitor("203.0.113.9"), { ...env, CASCADE_DAILY_LIVE_RUNS: "7" })).message, /could not be saved/);
  broken = false;
  assert.match((await takeRun(visitor("203.0.113.9"), { VERCEL: "1" })).message, /no storage to count/);
  assert.match((await takeRun(visitor("203.0.113.9"), { CASCADE_DAILY_LIVE_RUNS: "0" })).message, /turned off/);
});

test("Visits read storage a few times, not once per map per visit", async () => {
  Object.assign(ops, { get: 0, cachedGet: 0, head: 0, put: 0 });
  for (let i = 0; i < 50; i++) await index();
  assert.ok(ops.get <= 1, `50 visits to the index cost ${ops.get} storage reads`);
  const graph = { incidentId: "au-woolworths-dc", version: "f".repeat(12), generatedAt: "2026-12-27T00:00:00Z", stats: {}, calls: [{ ok: true }], nodes: [], links: [], findings: [] };
  files.set("cascade/manifest.json", { body: JSON.stringify({ incidents: {} }), etag: '"m"' });
  Object.assign(ops, { get: 0, cachedGet: 0, head: 0, put: 0 });
  await save({ ...graph, incidentId: "au-test-limits", nodes: [{ id: "org:a", kind: "organisation", status: "confirmed", money: [] }] });
  assert.equal(ops.put, 4, "a saved run costs four writes: version, list, latest and manifest");
  Object.assign(ops, { get: 0, cachedGet: 0, head: 0, put: 0 });
  for (let i = 0; i < 50; i++) await latest("au-test-limits");
  assert.equal(ops.get + ops.cachedGet, 0, "the instance that saved a map already holds it");
});

test("the address Vercel sets is the one counted, whatever else a visitor sends (found by onchaindc)", async () => {
  const { visitorOf } = await import("../api/_lib/limits.js");
  const of = (headers) => visitorOf({ headers }, "2026-12-29", { VERCEL: "1" });
  const real = { "x-vercel-forwarded-for": "198.51.100.7" };
  for (const spoof of ["203.0.113.1", "203.0.113.2"]) assert.equal(of({ ...real, "x-real-ip": spoof, "x-forwarded-for": spoof }), of(real), "a sent header changes nothing");
  assert.notEqual(of({ "x-vercel-forwarded-for": "198.51.100.8" }), of(real));
});
