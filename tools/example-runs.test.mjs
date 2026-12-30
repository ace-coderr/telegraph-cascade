// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// The built-in examples: one new run a day each, the last saved result for up to a week when a run cannot be had,
// one run for two presses at once, and nothing saved from a visitor's own run. No network and no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { keptExample, forgetExamples, forgetUnderWay, FRESH, LAST } from "../api/_lib/example-runs.js";
import { builtInExample, datedSim } from "../api/_lib/example-sims.js";
import { SIM_EXAMPLES, FREE_SIM_EXAMPLE } from "../public/simulate.js";
import { setTransport, service, aService, viaTelegraph } from "../public/words.js";

const HOUR = 3_600_000;
const start = Date.parse("2026-12-30T01:00:00.000Z");

/** One example with a clock and a stand-in run that can be refused, fail or answer. */
function rig({ name = "x" } = {}) {
  const at = { now: start, mode: "ok", runs: 0, hold: null };
  at.press = () =>
    keptExample({
      name,
      env: {},
      now: () => at.now,
      wait: async () => {},
      open: (s) => s.result || null,
      seal: (result) => ({ result }),
      blocked: async () => (at.mode === "limit" ? "limit reached" : null),
      worse: (value, saved) => value.missed > saved.missed,
      run: async () => {
        at.runs++;
        await at.hold;
        if (at.mode === "throw") throw Error("the node did not answer");
        return { value: { n: at.runs, missed: at.mode === "ok" ? 0 : 1 }, ok: at.mode !== "fail" };
      },
    });
  return at;
}

test("An example is run once a day, and in between its saved result is shown without a run", async () => {
  forgetExamples();
  const x = rig();
  const first = await x.press();
  assert.deepEqual([first.result.n, first.isNew, first.why], [1, true, null]);
  for (const later of [HOUR, 12 * HOUR, FRESH - 1]) {
    x.now = start + later;
    const again = await x.press();
    assert.deepEqual([again.result.n, again.isNew, again.why, again.at], [1, undefined, null, new Date(start).toISOString()]);
  }
  assert.equal(x.runs, 1);
  x.now = start + FRESH;
  assert.equal((await x.press()).result.n, 2, "a day later it is run again");
  assert.equal(x.runs, 2);
});

test("At the limit the last saved result is shown with its date, for up to seven days", async () => {
  forgetExamples();
  const x = rig();
  await x.press();
  x.mode = "limit";
  for (const later of [FRESH, 3 * FRESH, LAST - 1]) {
    x.now = start + later;
    const got = await x.press();
    assert.deepEqual([got.result.n, got.why, got.at], [1, "limit", new Date(start).toISOString()]);
  }
  assert.equal(x.runs, 1, "a refused press runs nothing");
  x.now = start + LAST;
  assert.deepEqual(await x.press(), { refused: "limit reached" }, "after seven days there is nothing left to show");
});

test("A run that fails shows the saved result, and is not tried again that day", async () => {
  for (const mode of ["fail", "throw", "partial"]) {
    forgetExamples();
    const x = rig();
    await x.press();
    x.mode = mode;
    x.now = start + FRESH;
    const got = await x.press();
    assert.deepEqual([got.result.n, got.why, x.runs], [1, "failed", 2], mode);
    x.mode = "ok";
    x.now += 5 * HOUR;
    assert.deepEqual([(await x.press()).why, x.runs], ["failed", 2], `${mode}: one attempt a day`);
    x.now = start + 2 * FRESH;
    assert.deepEqual([(await x.press()).result.n, x.runs], [3, 3], `${mode}: the next day it is tried again`);
  }
});

test("Two presses at once start one run, with nothing saved and with an old result saved", async () => {
  forgetExamples();
  const x = rig();
  let go;
  x.hold = new Promise((r) => (go = r));
  const both = [x.press(), x.press()];
  setTimeout(go, 5);
  const [a, b] = await Promise.all(both);
  assert.deepEqual([x.runs, a.result.n, b.result.n], [1, 1, 1]);
  x.now = start + FRESH;
  x.hold = new Promise((r) => (go = r));
  const again = [x.press(), x.press(), x.press()];
  setTimeout(go, 5);
  assert.deepEqual((await Promise.all(again)).map((g) => g.result.n), [2, 2, 2]);
  assert.equal(x.runs, 2);
});

test("With nothing ever saved, a refusal stays a refusal and a failed run can be tried again", async () => {
  forgetExamples();
  const x = rig();
  x.mode = "limit";
  assert.deepEqual(await x.press(), { refused: "limit reached" });
  assert.equal(x.runs, 0);
  x.mode = "fail";
  assert.deepEqual(await x.press(), { value: { n: 1, missed: 1 } });
  x.mode = "ok";
  assert.equal((await x.press()).result.n, 2);
});

test("Only the page's own examples are kept, never a run with other choices", () => {
  const names = SIM_EXAMPLES.map((e) => builtInExample({ target: e.target, durationHours: e.hours, scenario: e.scenario }));
  assert.equal(new Set(names.filter(Boolean)).size, SIM_EXAMPLES.length, "one file for each");
  assert.ok(names.every((n) => /^cascade\/examples\/sim-[a-z0-9-]+\.json$/.test(n)));
  const e = SIM_EXAMPLES[0];
  const exact = { target: e.target, durationHours: e.hours, scenario: e.scenario };
  for (const other of [{ contract: "we are owed a refund" }, { states: ["VIC"] }, { backupHours: 4 }, { durationHours: 24 }, { scenario: "best" }, { target: "org:optus" }])
    assert.equal(builtInExample({ ...exact, ...other }), null, JSON.stringify(other));
  assert.equal(builtInExample({ target: FREE_SIM_EXAMPLE.target, durationHours: 168, scenario: "baseline", states: ["VIC"] }), null, "the free grid one asks nobody");
});

test("A port's waiting time says when it was read, and is left out after a day", () => {
  const result = {
    portConditions: { port: "Port of Melbourne", caveats: ["The wait is an estimate."] },
    assumptions: ["The port is shut.", "Port of Melbourne (AUMEL) before this what-if: low congestion, and a wait of about 12 hours.", "The wait is an estimate."],
  };
  const at = "2026-12-28T10:12:00.000Z";
  const fresh = datedSim(result, { at });
  assert.match(fresh.assumptions[1], /before this what-if, read at 10:12 UTC on 28 Dec 2026: low congestion/);
  assert.deepEqual(fresh.saved, { at });
  const older = datedSim(result, { at, why: "limit" });
  assert.deepEqual(older.assumptions, ["The port is shut."]);
  assert.equal(older.portConditions, undefined);
  assert.deepEqual(older.saved, { at, why: "limit" });
  assert.equal(datedSim(result, { at, isNew: true }).saved, undefined);
});

test("The outside services are named Telegraph's only when the calls go through it", () => {
  for (const [transport, through] of [["telegraph-key", true], ["telegraph-escrow", true], ["direct-endpoint", false], ["snapshot", false], ["none", false], [undefined, false]]) {
    setTransport(transport);
    assert.equal(viaTelegraph(), through, String(transport));
    assert.equal(service(), through ? "Telegraph service" : "AI service");
    assert.equal(aService(), through ? "A Telegraph service" : "An AI service");
  }
  setTransport(undefined);
});

// Through the two addresses, with a stand-in for the node: what a browser is sent.
const set = { TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24), CASCADE_JOB_RESERVE_USD: "0", CASCADE_DAILY_LIMIT_USD: "5", TELEGRAPH_URL: "https://node3.example.com" };

async function withNode(answer, fn) {
  const real = { fetch: globalThis.fetch, now: Date.now };
  const before = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]]));
  const node = { asked: 0, now: Date.now() };
  Object.assign(process.env, set);
  Date.now = () => node.now;
  globalThis.fetch = async (u, options) => {
    const id = /\/api\/miners\/(\d+)$/.exec(String(u))?.[1];
    if (id) return Response.json({ miner: { registration_id: Number(id), activation_status: "active", min_price_usdc: "10000" } });
    node.asked++;
    return Response.json({ result: answer(String(u), options), cost_usd: 0.01 });
  };
  try {
    return await fn(node);
  } finally {
    globalThis.fetch = real.fetch;
    Date.now = real.now;
    for (const [k, v] of Object.entries(before)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
}
async function post(handler, url, body) {
  let out = "";
  const req = Object.assign(Readable.from([JSON.stringify(body)]), { method: "POST", url, headers: { "content-type": "application/json", "x-real-ip": "192.0.2.44" }, socket: {} });
  const res = { statusCode: 200, setHeader() {}, write: (s) => (out += s), end: (s) => (out += s || "") };
  await handler(req, res);
  return { status: res.statusCode, ...JSON.parse(out) };
}

test("Through the address, a pressed what-if is saved, shown again without asking, and shown at the limit", async () => {
  const { default: handler } = await import("../api/detonate.js");
  forgetExamples();
  const e = SIM_EXAMPLES[0];
  const body = { target: e.target, durationHours: e.hours, scenario: e.scenario, contract: "", example: true };
  await withNode(() => ({ known: false, relies_on_it: [] }), async (node) => {
    const first = await post(handler, "/api/detonate", body);
    assert.equal(first.ok, true);
    assert.equal(first.result.saved, undefined);
    const asked = node.asked;
    assert.ok(asked > 0);
    node.now += HOUR;
    const second = await post(handler, "/api/detonate", body);
    assert.equal(node.asked, asked, "nobody was asked again");
    assert.equal(second.result.generatedAt, first.result.generatedAt);
    assert.ok(second.result.saved.at);
    process.env.CASCADE_DAILY_LIMIT_USD = "0.01";
    node.now += 2 * FRESH;
    const at = await post(handler, "/api/detonate", body);
    assert.equal(node.asked, asked);
    assert.deepEqual([at.ok, at.result.saved.why, at.result.generatedAt], [true, "limit", first.result.generatedAt]);
    // Their own run with the very same choices is not answered from the example, so the limit refuses it.
    const own = await post(handler, "/api/detonate", { ...body, example: false });
    assert.deepEqual([own.status, own.ok, own.result], [429, false, undefined]);
    node.now += LAST;
    assert.equal((await post(handler, "/api/detonate", body)).status, 429, "nothing is left to show after a week");
  });
});

test("Through the address, a visitor's own simulation saves nothing", async () => {
  const { default: handler } = await import("../api/detonate.js");
  forgetExamples();
  const e = SIM_EXAMPLES[2];
  const own = { target: e.target, durationHours: e.hours, scenario: e.scenario, contract: "" };
  await withNode(() => ({ known: false, relies_on_it: [] }), async () => {
    assert.equal((await post(handler, "/api/detonate", own)).ok, true);
    process.env.CASCADE_DAILY_LIMIT_USD = "0.01";
    assert.equal((await post(handler, "/api/detonate", { ...own, example: true })).status, 429, "there was nothing kept from it");
  });
});

test("Through the address, an old situation example is shown at the limit without what described that day", async () => {
  const { default: handler } = await import("../api/situation.js");
  const { forget } = await import("../api/_lib/saved-answers.js");
  forget();
  forgetExamples();
  const answer = JSON.stringify({ needs: [{ kind: "power", what: "electricity", who: [], behind: "", if_lost: "work stops" }], serves: [] });
  const text = "I run a small cafe in Hobart";
  await withNode((u) => (u.includes("omni-chat") ? { choices: [{ message: { content: answer } }] } : { answer }), async (node) => {
    const first = await post(handler, "/api/situation", { text });
    assert.equal(first.ok, true, first.error);
    const asked = node.asked;
    node.now += HOUR;
    const second = await post(handler, "/api/situation", { text });
    assert.ok(second.reusedAt);
    assert.equal(second.older, undefined);
    assert.equal(node.asked, asked);
    process.env.CASCADE_DAILY_LIMIT_USD = "0.01";
    node.now += 2 * FRESH;
    const old = await post(handler, "/api/situation", { text });
    assert.deepEqual([old.ok, old.older, old.grid, old.news, old.delays, old.about], [true, "limit", null, null, {}, text]);
    assert.equal(node.asked, asked);
    // The same words typed another way are a visitor's own, so they are not answered from the example.
    assert.equal((await post(handler, "/api/situation", { text: "I run a little cafe in Hobart" })).status, 429);
    node.now += LAST;
    assert.equal((await post(handler, "/api/situation", { text })).status, 429);
  });
});

test("A run another server is making is waited for, not started again", async () => {
  // `theirs` is another server's press: it holds the claim in the store, and this server knows nothing of it.
  for (const when of ["before we look", "between our look and our claim"]) {
    forgetExamples();
    let runs = 0,
      go,
      theirs;
    const done = new Promise((r) => (go = r));
    const press = (more = {}) =>
      keptExample({
        name: "shared",
        env: {},
        open: (s) => s.result || null,
        seal: (result) => ({ result }),
        run: async () => {
          runs++;
          await done;
          return { value: { n: runs }, ok: true };
        },
        // The other server finishes while this one waits.
        wait: async () => {
          go();
          await theirs;
        },
        ...more,
      });
    const startTheirs = async () => {
      theirs = press();
      await new Promise((r) => setTimeout(r, 5));
      forgetUnderWay();
    };
    if (when === "before we look") await startTheirs();
    const mine = await press(when === "before we look" ? {} : { blocked: startTheirs });
    assert.deepEqual([runs, mine.result.n, mine.why], [1, 1, null], when);
    await theirs;
  }
});
