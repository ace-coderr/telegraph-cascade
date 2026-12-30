// SPDX-License-Identifier: Apache-2.0
// The same question is answered from what was saved, and nothing a person wrote is kept. Offline: storage is a stand-in.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const files = new Map();
globalThis.answersBlob = {
  get: async (name) => (files.has(name) ? { statusCode: 200, stream: new Response(files.get(name)).body } : null),
  put: async (name, body) => void files.set(name, body),
  head: async () => ({}),
};
const fake = "data:text/javascript,export const get=(...a)=>globalThis.answersBlob.get(...a);export const put=(...a)=>globalThis.answersBlob.put(...a);export const head=(...a)=>globalThis.answersBlob.head(...a);";
registerHooks({ resolve: (spec, context, next) => (spec === "@vercel/blob" ? { url: fake, shortCircuit: true } : next(spec, context)) });
const { recall, remember, forget, KEPT_FOR, PARTIAL_FOR, EXAMPLE_KEPT_FOR } = await import("../api/_lib/saved-answers.js");

const env = { BLOB_READ_WRITE_TOKEN: "local-test-only", CRON_SECRET: "test-only" };
const asked = { text: "I am Jane Citizen and I sell flowers in Geelong", answers: [{ q: "Which state?", a: "VIC" }], domain: "janeflowers.example.com.au" };
const result = (usable = true) => ({
  ok: true,
  about: asked.text,
  answers: asked.answers,
  domain: asked.domain,
  states: ["VIC"],
  needs: [{ kind: "power", what: "electricity", who: ["Jane Citizen Flowers"] }],
  serves: [],
  heard: [{ miner: "First", usable: true }, { miner: "Second", usable }],
  dns: { domain: asked.domain, status: "checked" },
  calls: [{ miner: { id: "1" }, question: `What does this person rely on: ${asked.text}`, request: { question: asked.text }, costUsd: 0.01 }],
});

test("The same question gets the saved answer for three hours, whatever its case and spacing", async () => {
  files.clear();
  const at = Date.now();
  await remember(asked, result(), env, at);
  const again = await recall({ ...asked, text: "  I am jane citizen and I SELL flowers in Geelong.  " }, env, at + 60_000);
  assert.equal(again.needs[0].what, "electricity");
  assert.equal(again.dns.domain, asked.domain);
  assert.equal(again.reusedAt, new Date(at).toISOString());
  assert.ok(again.calls.every((c) => c.cached));
  assert.equal(await recall({ ...asked, text: "I sell flowers in Ballarat" }, env, at), null);
  assert.equal(await recall({ ...asked, answers: [] }, env, at), null);
  assert.equal(await recall({ ...asked, domain: "" }, env, at), null);
  assert.equal(await recall(asked, env, at + KEPT_FOR), null);
});

test("What is stored holds no name, word, answer or domain of the visitor's", async () => {
  files.clear();
  await remember(asked, result(), env);
  const [[name, body]] = [...files];
  assert.match(name, /^cascade\/answers\/[a-f0-9]{32}\.json$/);
  for (const private_ of ["Jane", "Citizen", "flowers", "Geelong", "janeflowers", "electricity"]) assert.ok(!(name + body).includes(private_), private_);
  assert.equal(await recall(asked, { ...env, CRON_SECRET: "another" }), null, "and cannot be read without the server's secret");
});

test("With one miner silent the answer is kept for ten minutes only, and a failed store is no error", async () => {
  files.clear();
  forget();
  const at = Date.now();
  await remember(asked, result(false), {}, at);
  assert.ok(await recall(asked, {}, at + PARTIAL_FOR - 1));
  assert.equal(await recall(asked, {}, at + PARTIAL_FOR), null);
  const put = globalThis.answersBlob.put;
  globalThis.answersBlob.put = async () => {
    throw Error("down");
  };
  await remember(asked, result(), env);
  globalThis.answersBlob.put = put;
});

test("The address answers a repeated question without asking anyone again", async () => {
  const { Readable } = await import("node:stream");
  const { default: handler } = await import("../api/situation.js");
  forget();
  const answer = JSON.stringify({ needs: [{ kind: "power", what: "electricity", who: [], behind: "", if_lost: "work stops" }], serves: [] });
  const real = globalThis.fetch;
  let asks = 0;
  globalThis.fetch = async (u) => {
    asks++;
    const body = String(u).includes("omni-chat") ? { choices: [{ message: { content: answer } }] } : { answer };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  const post = async (text) => {
    let out = "";
    const req = Object.assign(Readable.from([JSON.stringify({ text })]), { method: "POST", url: "/api/situation", headers: { "content-type": "application/json" }, socket: {} });
    const res = { statusCode: 200, setHeader() {}, write: (s) => (out += s), end: (s) => (out += s || "") };
    await handler(req, res);
    return JSON.parse(out);
  };
  try {
    const first = await post("I mend nets in a shed");
    assert.equal(first.ok, true);
    assert.equal(first.reusedAt, undefined);
    const before = asks;
    assert.ok(before > 0);
    const [second, third] = [await post("I mend nets in a shed"), await post("  i mend NETS in a shed.")];
    assert.equal(asks, before, "nobody was asked again");
    assert.deepEqual([!!second.reusedAt, third.needs[0].kind, third.about], [true, "power", "i mend NETS in a shed."]);
  } finally {
    globalThis.fetch = real;
  }
});

test("Follow-up answers to a question already answered do not use a run; made-up ones on a new question do", async () => {
  const { Readable } = await import("node:stream");
  const { default: handler } = await import("../api/situation.js");
  forget();
  const answer = JSON.stringify({ needs: [{ kind: "power", what: "electricity", who: [], behind: "", if_lost: "work stops" }], serves: [] });
  const real = globalThis.fetch;
  // Its own node address, so no price looked up by an earlier test is remembered for these calls.
  const set = { TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24), CASCADE_JOB_RESERVE_USD: "0", TELEGRAPH_URL: "https://node.example.com" };
  Object.assign(process.env, set);
  globalThis.fetch = async (u) => {
    const id = /\/api\/miners\/(\d+)/.exec(String(u))?.[1];
    const body = id ? { miner: { registration_id: Number(id), activation_status: "active", min_price_usdc: "10000" } } : { result: { answer }, cost_usd: 0.01 };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  const post = async (text, answers = []) => {
    let out = "";
    const req = Object.assign(Readable.from([JSON.stringify({ text, answers })]), { method: "POST", url: "/api/situation", headers: { "content-type": "application/json", "x-real-ip": "192.0.2.7" }, socket: {} });
    const res = { statusCode: 200, setHeader() {}, write: (s) => (out += s), end: (s) => (out += s || "") };
    await handler(req, res);
    return JSON.parse(out);
  };
  const reply = (a) => [{ q: "Do you sell online?", a }];
  try {
    for (const text of ["I mend umbrellas", "I sharpen knives", "I repair clocks", "I paint signs", "I bind books", "I fix bikes"]) {
      const r = await post(text);
      assert.equal(r.ok, true, `${text}: ${r.error} ${JSON.stringify(r.calls?.map((c) => c.error))}`);
    }
    assert.match((await post("I tune pianos")).limited, /6 runs of your own situation/);
    assert.match((await post("I tune pianos", reply("yes"))).limited, /6 runs/, "answers do not make a new question free");
    const followed = await post("I mend umbrellas", reply("yes"));
    assert.equal(followed.ok, true);
    assert.equal(followed.reusedAt, undefined, "it is asked again, with the answer");
  } finally {
    globalThis.fetch = real;
    for (const k of Object.keys(set)) delete process.env[k];
  }
});

test("Through the address, two runs with no readable answer are free and the third counts", async () => {
  const { Readable } = await import("node:stream");
  const { default: handler } = await import("../api/situation.js");
  forget();
  const real = globalThis.fetch;
  const set = { TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24), CASCADE_JOB_RESERVE_USD: "0", TELEGRAPH_URL: "https://node2.example.com" };
  Object.assign(process.env, set);
  globalThis.fetch = async (u) => {
    const id = /\/api\/miners\/(\d+)/.exec(String(u))?.[1];
    const body = id ? { miner: { registration_id: Number(id), activation_status: "active", min_price_usdc: "10000" } } : { result: { answer: "no list here" }, cost_usd: 0.01 };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  const post = async (text) => {
    let out = "";
    const req = Object.assign(Readable.from([JSON.stringify({ text })]), { method: "POST", url: "/api/situation", headers: { "content-type": "application/json", "x-real-ip": "192.0.2.99" }, socket: {} });
    const res = { statusCode: 200, setHeader() {}, write: (s) => (out += s), end: (s) => (out += s || "") };
    await handler(req, res);
    return JSON.parse(out);
  };
  try {
    for (let i = 1; i <= 8; i++) assert.match((await post(`I mend kites, try ${i}`)).error, /Neither Telegraph service/, `try ${i}`);
    assert.match((await post("I mend kites, try 9")).limited, /6 runs of your own situation/);
  } finally {
    globalThis.fetch = real;
    for (const k of Object.keys(set)) delete process.env[k];
  }
});

test("An answer saved under another prompt or form is not given back, and follow-up rounds are not renewed by it", async () => {
  const { createHmac } = await import("node:crypto");
  const { idOf } = await import("../api/_lib/saved-answers.js");
  const { VERSION, promptFor } = await import("../api/_lib/situation.js");
  files.clear();
  await remember(asked, result(), env);
  const question = JSON.stringify(["i am jane citizen and i sell flowers in geelong", [["which state", "vic"]], "janeflowers.example.com.au"]);
  const named = (q) => `cascade/answers/${createHmac("sha256", env.CRON_SECRET).update(`name|${q}`).digest("hex").slice(0, 32)}.json`;
  assert.deepEqual([...files.keys()], [named(`${VERSION}|${question}`)], "the version is part of the file's key");
  // A file under the name used before the version was part of it is never read.
  files.set(named(question), [...files.values()][0]);
  files.delete(named(`${VERSION}|${question}`));
  assert.equal(await recall(asked, env), null);
  // The count of follow-ups is kept under the question alone, as before, so a new version gives no fresh rounds.
  assert.equal(named(question), `cascade/answers/${idOf(asked, env)}.json`);
  assert.match(VERSION, /^\d+-[a-f0-9]{8}$/);
  assert.ok(promptFor("?").length > 100);
});

const EXAMPLE = "I run a small cafe in Hobart";
const example = { text: EXAMPLE, answers: [], domain: "" };

test("An example sentence keeps its readable answer for 24 hours, full or partial", async () => {
  const at = Date.now();
  for (const usable of [true, false]) {
    files.clear();
    await remember(example, result(usable), env, at);
    const late = await recall(example, env, at + EXAMPLE_KEPT_FOR - 1);
    assert.equal(late.reusedAt, new Date(at).toISOString(), "and it says when it was made");
    assert.equal(await recall(example, env, at + EXAMPLE_KEPT_FOR), null);
  }
  assert.equal(EXAMPLE_KEPT_FOR, 24 * 3_600_000);
});

test("The 24 hours are for the exact sentence alone: a visitor's own words keep their usual hours", async () => {
  const at = Date.now();
  const own = [
    { ...example, text: "i run a small cafe in hobart." },
    { ...example, text: "I run a small cafe in Launceston" },
    { ...example, domain: "cafe.example.com.au" },
    { ...example, answers: [{ q: "Which state?", a: "TAS" }] },
  ];
  for (const asked of own) {
    for (const [usable, kept] of [[true, KEPT_FOR], [false, PARTIAL_FOR]]) {
      files.clear();
      await remember(asked, result(usable), env, at);
      assert.ok(await recall(asked, env, at + kept - 1), JSON.stringify(asked));
      assert.equal(await recall(asked, env, at + kept), null, JSON.stringify(asked));
    }
  }
  // The same words typed another way neither get the example's day-old answer nor replace it.
  files.clear();
  await remember(example, result(), env, at);
  assert.equal(await recall(own[0], env, at + 60_000), null);
  await remember(own[0], result(false), env, at + 60_000);
  assert.equal((await recall(example, env, at + 20 * 3_600_000)).reusedAt, new Date(at).toISOString());
});

test("A saved example costs nothing and uses no run; one with no saved answer says which limit stops it", async () => {
  const { Readable } = await import("node:stream");
  const { default: handler } = await import("../api/situation.js");
  forget();
  const answer = JSON.stringify({ needs: [{ kind: "power", what: "electricity", who: [], behind: "", if_lost: "work stops" }], serves: [] });
  const real = globalThis.fetch;
  const set = { TELEGRAPH_API_KEY: "tgk_" + "y".repeat(24), CASCADE_JOB_RESERVE_USD: "0", TELEGRAPH_URL: "https://node3.example.com" };
  Object.assign(process.env, set);
  let asks = 0;
  globalThis.fetch = async (u) => {
    asks++;
    const id = /\/api\/miners\/(\d+)/.exec(String(u))?.[1];
    const body = id ? { miner: { registration_id: Number(id), activation_status: "active", min_price_usdc: "10000" } } : { result: { answer }, cost_usd: 0.01 };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  };
  const call = async (method, url, body) => {
    let out = "";
    const req = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), { method, url, headers: { "content-type": "application/json", "x-real-ip": "192.0.2.55" }, socket: {} });
    const res = { statusCode: 200, setHeader() {}, write: (s) => (out += s), end: (s) => (out += s || "") };
    await handler(req, res);
    return { status: res.statusCode, ...JSON.parse(out) };
  };
  const post = (text) => call("POST", "/api/situation", { text });
  try {
    const made = await post(EXAMPLE);
    assert.equal(made.ok, true, made.error);
    assert.equal(made.reusedAt, undefined);
    // Pressed again, many times over: nobody is asked, and the visitor still has five of their six runs.
    let before = asks;
    for (let i = 0; i < 10; i++) assert.ok((await post(EXAMPLE)).reusedAt);
    assert.equal(asks, before);
    for (let i = 1; i <= 5; i++) assert.equal((await post(`I mend sails, loft ${i}`)).ok, true, `own run ${i}`);
    assert.match((await post("I mend sails, loft 6")).limited, /6 runs/);
    // At the limit the saved example still answers, and one that was never asked says why it can't.
    before = asks;
    const again = await post(EXAMPLE);
    assert.deepEqual([again.status, again.ok, !!again.reusedAt], [200, true, true]);
    const none = await post("I run a hair salon in Adelaide and most people pay by card");
    assert.deepEqual([none.status, none.ok], [429, false]);
    assert.match(none.limited, /6 runs of your own situation/);
    assert.equal(asks, before);
    // What is read beside a saved example pays for nothing: the same address without `kept` would ask.
    const near = await call("GET", "/api/situation?near=NT&place=Darwin&kept=1");
    assert.deepEqual([near.ok, near.now.storm, near.now.unasked], [true, null, true]);
    assert.equal(asks, before, "nothing asked for a saved answer");
    await call("GET", "/api/situation?near=NT&place=Darwin");
    assert.ok(asks > before);
  } finally {
    globalThis.fetch = real;
    for (const k of Object.keys(set)) delete process.env[k];
  }
});

test("The free grid example pays for no price or storm reading", async () => {
  const { Readable } = await import("node:stream");
  const { default: handler } = await import("../api/detonate.js");
  const { forget: forgetConditions } = await import("../api/_lib/conditions.js");
  forgetConditions();
  const real = globalThis.fetch;
  let asks = 0;
  globalThis.fetch = async () => (asks++, new Response("{}", { status: 503 }));
  const post = async (body) => {
    let out = "";
    const req = Object.assign(Readable.from([JSON.stringify(body)]), { method: "POST", url: "/api/detonate", headers: { "content-type": "application/json" }, socket: {} });
    const res = { statusCode: 200, setHeader() {}, write: (s) => (out += s), end: (s) => (out += s || "") };
    await handler(req, res);
    return JSON.parse(out);
  };
  try {
    const r = await post({ target: "grid:vic1", durationHours: 168, scenario: "baseline", states: ["VIC"], kept: true });
    assert.equal(r.ok, true, r.error);
    assert.equal(asks, 0);
    assert.match(r.result.openQuestions.join(" "), /not checked, so that this example costs nothing/);
  } finally {
    globalThis.fetch = real;
  }
});
