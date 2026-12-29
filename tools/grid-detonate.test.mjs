// SPDX-License-Identifier: Apache-2.0
// Detonate power grid targets. Offline: they call no miner, because no miner documents who is supplied where.
import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { detonate, targets, asksNoMiner } from "../api/_lib/detonate.js";

const run = (o) => detonate({ target: "grid:sa1", durationHours: 168, scenario: "baseline", env: {}, ...o });
const you = (r) => r.nodes.filter((n) => n.depth === 1);

test("Each AEMO region is a target and is labelled a simulation", async () => {
  assert.deepEqual(targets().filter((t) => t.gridRegion).map((t) => t.gridRegion).sort(), ["NSW1", "QLD1", "SA1", "TAS1", "VIC1"]);
  const r = await run({});
  assert.equal(r.simulation, true);
  assert.deepEqual(r.regions, ["SA"]);
  assert.ok(Array.isArray(r.questions) && Array.isArray(r.findings), "the node inspector reads both lists");
});

test("Without states no dependant is drawn, and other organisations stay unknown", async () => {
  await assert.rejects(run({ states: ["nonsense"] }), /Unknown state code: "nonsense"/);
  for (const states of [[], ["VIC", "WA"]]) {
    const r = await run({ states, scenario: "worst" });
    assert.equal(r.nodes.length, 1);
    assert.equal(r.stats.exposed, 0);
    assert.ok(r.openQuestions.some((q) => /Who else loses power in South Australia/.test(q)));
    assert.ok(r.openQuestions.some((q) => /Where you operate/.test(q)));
  }
});

test("Backup power decides when, and whether, your sites are exposed", async () => {
  const cases = [
    [{ backupHours: 0 }, "simulated", undefined],
    [{ backupHours: 48 }, "simulated", 2],
    [{ backupHours: 60 }, "simulated", 3],
    [{ backupHours: 168 }, "unknown", undefined],
    [{ backupHours: 48, durationHours: 24 }, "unknown", undefined],
    [{ backupHours: 48, durationHours: 24, scenario: "worst" }, "simulated", undefined],
    [{ backupHours: 0, durationHours: 720, scenario: "best" }, "unknown", undefined],
  ];
  for (const [o, status, day] of cases) {
    const [n] = you(await run({ states: ["SA"], ...o }));
    assert.deepEqual([n.status, n.exposedFromDay], [status, day], JSON.stringify(o));
  }
});

test("New South Wales and the ACT share one region, each drawn only if you operate there", async () => {
  assert.deepEqual(you(await run({ target: "grid:nsw1", states: ["ACT", "NSW", "SA", "ACT"] })).map((n) => n.id), ["you:act", "you:nsw"]);
  assert.deepEqual(you(await run({ target: "grid:nsw1", states: ["ACT"] })).map((n) => n.name), ["Your sites in the ACT"]);
});

test("The wording never says that a site lost power, and the real event keeps its notices", async () => {
  for (const scenario of ["best", "baseline", "worst"])
    for (const n of you(await run({ states: ["SA"], scenario, backupHours: 5 }))) assert.match(n.relation, /^If your sites here lose power|Nobody can say whether your sites/);
  const r = await run({});
  assert.deepEqual(r.observed.evidence.map((e) => e.noticeId), [146290, 146292]);
});

test("A grid run with no contract takes nothing from the day's limit, on the website or in MCP", async () => {
  const env = { ...process.env };
  Object.assign(process.env, { TELEGRAPH_API_KEY: "tgk_" + "g".repeat(24), CASCADE_DAILY_LIMIT_USD: "0" });
  delete process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.VERCEL;
  try {
    const call = async (handler, body) => {
      const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { method: "POST", url: "/api", headers: {} });
      let raw = "";
      const res = { statusCode: 200, setHeader: () => {}, write: (c) => (raw += c), end: (c = "") => (raw += c) };
      await handler(req, res);
      return { status: res.statusCode, json: JSON.parse(raw) };
    };
    const { default: web } = await import("../api/detonate.js");
    const { default: mcp } = await import("../api/mcp.js");
    const ran = await call(web, { target: "grid:nsw1", states: ["NSW"], backupHours: 8 });
    assert.deepEqual([ran.status, ran.json.result.nodes[1].exposedFromDay], [200, 1]);
    const tool = await call(mcp, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "cascade_detonate", arguments: { target: "grid:nsw1", states: ["NSW"], backupHours: 8 } } });
    assert.match(tool.json.result.content[0].text, /you:nsw|Your sites in NSW/);
    // A pasted contract is read by a miner, so it still needs budget.
    assert.equal((await call(web, { target: "grid:nsw1", contract: "Service credits of 5%." })).status, 429);
    assert.equal(asksNoMiner({ target: "Telstra" }), false);
    assert.equal(asksNoMiner({ target: "grid:nsw1", contract: "Terms" }), false);
    assert.equal(asksNoMiner({ target: "New South Wales and the ACT power grid" }), true);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k];
    Object.assign(process.env, env);
  }
});
