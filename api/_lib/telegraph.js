// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Telegraph direct miner requests. Every intelligence call in Cascade goes through ask().
//
// Transports, chosen from the server environment (never from a request):
//   telegraph-key     TELEGRAPH_API_KEY set. POST {TELEGRAPH_API_URL}/engine/ask/{miner id}, paid by the Anjoman account.
//   telegraph-escrow  TELEGRAPH_PRIVATE_KEY set. POST {TELEGRAPH_URL}/engine/v1/ask/{miner}; the 402 escrow challenge is
//                     signed with EIP-191 personal_sign and the ask is sent again with X-PAYMENT. Charged in the epoch ledger.
//   direct-endpoint   Development fallback when no Telegraph credentials exist, or when a miner is still pending
//                     validation and the node cannot route it. The provenance says so on every finding.
// The provenance record returned with each answer reflects what actually executed.
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomBytes } from "node:crypto";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bounded } from "./io.js";
import { siteUrl } from "./site.js";
import { AI_ERROR, plainError } from "../../public/core.js";

const enc = new TextEncoder();
const hex = (bytes) => Buffer.from(bytes).toString("hex");
const fromHex = (s) => Uint8Array.from(Buffer.from(String(s).replace(/^0x/, ""), "hex"));

// Telegraph lets one account key make 30 requests a minute and refuses the rest with 429, uncharged (its API key guide,
// read 28 December 2026). A daily job on 28 December 2026 sent them all at once: the first 30 were answered.
const KEY_LIMIT = 30;
const MIN_CALL_MS = 3_000; // time a request still needs once it is sent
const MAX_IDLE_WAIT_MS = 20_000; // the longest wait where the caller set no deadline
const openings = new Map(); // key -> times requests were or will be sent

/** Waits for the key's next opening. False, without waiting, when none comes before `until`. */
async function opening(c, until) {
  const now = Date.now();
  const times = (openings.get(c.apiKey) || []).filter((t) => now - t < c.minuteMs);
  openings.set(c.apiKey, times);
  const at = times.length < c.perMinute ? now : times[times.length - c.perMinute] + c.minuteMs;
  if (at > now && at > (until === Infinity ? now + MAX_IDLE_WAIT_MS : until - MIN_CALL_MS)) return false;
  times.push(at);
  times.sort((a, b) => a - b);
  if (at > now) await new Promise((done) => setTimeout(done, at - now));
  return true;
}
// Telegraph said the minute is used up, by this server or another: nothing more is sent until it has passed.
function minuteUsed(c) {
  const now = Date.now();
  openings.set(c.apiKey, Array(c.perMinute).fill(now));
}

/** Whether requests are spaced, so that a run needs minutes rather than seconds. */
export const paced = (env = process.env) => transport(env) === "telegraph-key";

// What another service sent, as words that can be judged: it may hand back an object, or its whole raw answer.
const wordsOf = (v) => (v == null ? "" : typeof v === "string" ? v : String(v.message || "") || JSON.stringify(v));
// Says who turned a request down. An error from the miner's own AI provider can sit anywhere in the body.
const fromTelegraph = (status, body) => {
  const whole = typeof body === "string" ? body : JSON.stringify(body ?? "");
  if (AI_ERROR.test(whole)) return plainError(whole, status);
  const said = wordsOf(body?.message || body?.reason || body?.error);
  const who = [401, 402, 403, 429].includes(status) ? "Refused by Telegraph" : "Telegraph could not answer";
  return plainError(`${who} (HTTP ${status})${said ? `: ${said}` : ""}`, status).slice(0, 300);
};

export function config(env = process.env) {
  const key = String(env.TELEGRAPH_PRIVATE_KEY || "").trim();
  const apiKey = String(env.TELEGRAPH_API_KEY || "").trim();
  return {
    node: String(env.TELEGRAPH_URL || "https://devnode.telegraphprotocol.com").replace(/\/+$/, ""),
    api: String(env.TELEGRAPH_API_URL || "https://backend.telegraphprotocol.com").replace(/\/+$/, ""),
    privateKey: /^0x[0-9a-fA-F]{64}$/.test(key) ? key : null,
    apiKey: /^(anjoman|tgk)_[A-Za-z0-9_-]{20,}$/.test(apiKey) ? apiKey : null,
    allowDirect: env.CASCADE_ALLOW_DIRECT !== "0",
    maxAskUsd: Number(env.CASCADE_MAX_ASK_USD || 0.05),
    dailyLimitUsd: Number(env.CASCADE_DAILY_LIMIT_USD || 1.5),
    // How requests made with an account key are spaced: one under Telegraph's limit, over a little more than its minute.
    perMinute: Number(env.TELEGRAPH_KEY_PER_MINUTE || KEY_LIMIT - 1),
    minuteMs: Number(env.TELEGRAPH_KEY_MINUTE_MS || 61_000),
  };
}

export function transport(env = process.env) {
  const c = config(env);
  if (c.apiKey) return "telegraph-key";
  if (c.privateKey) return "telegraph-escrow";
  return c.allowDirect ? "direct-endpoint" : "none";
}

// EIP-191 personal_sign, identical to viem's signMessage (checked in tools/telegraph.test.mjs).
export function personalSign(message, privateKey) {
  const body = enc.encode(message);
  const prefix = enc.encode(`\x19Ethereum Signed Message:\n${body.length}`);
  const all = new Uint8Array(prefix.length + body.length);
  all.set(prefix);
  all.set(body, prefix.length);
  const sig = secp256k1.sign(keccak_256(all), fromHex(privateKey), { prehash: false, format: "recovered" });
  return "0x" + hex(sig.slice(1)) + (27 + sig[0]).toString(16).padStart(2, "0");
}

export function addressOf(privateKey) {
  const pub = secp256k1.getPublicKey(fromHex(privateKey), false);
  const lower = hex(keccak_256(pub.slice(1)).slice(-20));
  const digest = hex(keccak_256(enc.encode(lower)));
  return "0x" + [...lower].map((c, i) => (parseInt(digest[i], 16) >= 8 ? c.toUpperCase() : c)).join("");
}

// The escrow X-PAYMENT header. It proves the ask was authorised; it cannot move funds.
export function escrowHeader(challenge, privateKey, now = Math.floor(Date.now() / 1000)) {
  const address = addressOf(privateKey);
  const authorization = {
    from: address,
    to: challenge.payTo,
    value: String(challenge.amount),
    validAfter: String(now - 10),
    validBefore: String(now + 60),
    nonce: "0x" + randomBytes(32).toString("hex"),
  };
  const message = String(challenge.extra?.message || "")
    .replaceAll("{from}", address.toLowerCase())
    .replaceAll("{nonce}", authorization.nonce)
    .replaceAll("{validAfter}", authorization.validAfter)
    .replaceAll("{validBefore}", authorization.validBefore);
  if (!message) throw Error("Escrow challenge has no message to sign");
  const envelope = {
    x402Version: 2,
    scheme: "escrow",
    network: challenge.network,
    payload: { signature: personalSign(message, privateKey), authorization },
  };
  return Buffer.from(JSON.stringify(envelope)).toString("base64");
}

function decode64(value) {
  try {
    return JSON.parse(Buffer.from(String(value), "base64").toString("utf8"));
  } catch {
    return null;
  }
}

// Prefer the PAYMENT-REQUIRED header (amounts in micro-USDC); fall back to the JSON body ("$0.01").
export function escrowChallenge(headers, body) {
  const fromHeader = decode64(headers.get?.("payment-required") || headers["payment-required"] || "");
  const list = fromHeader?.accepts || body?.accepts || [];
  const c = list.find((a) => a?.scheme === "escrow");
  if (!c) return null;
  const amount = c.amount ?? Math.round(Number(String(c.price || "").replace(/[^0-9.]/g, "")) * 1e6);
  return { ...c, amount: String(amount), priceUsd: Number(amount) / 1e6 };
}

// Spending is capped per ask and per UTC day. The day's total is shared by all server instances through budget.js,
// which reserves an allowance for each run; this is where paid requests draw from it.
// The key path reserves each miner's own listed price (read with its registration). This figure is only for sizing a
// run in advance: what each miner Cascade asks listed when it was last checked.
export const PRICE_USD = 0.01;
const allowances = new AsyncLocalStorage();
/** Run `fn` with at most `allowance.usd` of paid requests. `allowance.spent` is what was used. */
export const withAllowance = (allowance, fn) => allowances.run(allowance, fn);
const spend = { day: "", usd: 0 };
function today() {
  const day = new Date().toISOString().slice(0, 10);
  if (spend.day !== day) Object.assign(spend, { day, usd: 0 });
  return spend;
}
// Returns why the request may not be paid for, or null once the amount is counted. Every paid request needs an
// allowance reserved in shared storage first (budget.js). This instance's own total is only a second guard.
function charge(usd, c) {
  const a = allowances.getStore();
  if (!a || a.closed) return "No spending allowance was reserved for this request";
  if (a.spent + usd > a.usd + 1e-9) return "This run's spending allowance is used up";
  if (today().usd + usd > c.dailyLimitUsd) return "Daily limit reached for Telegraph spending";
  a.spent += usd;
  spend.usd += usd;
  return null;
}
// Corrects an amount already charged, once the real cost is known.
function adjust(usd) {
  const a = allowances.getStore();
  if (a) a.spent += usd;
  today().usd += usd;
}
/** What is left of the current allowance, or no limit where nothing is paid for. */
export const allowanceLeft = () => {
  const a = allowances.getStore();
  return a ? a.usd - a.spent : Infinity;
};
export const spentToday = () => ({ day: spend.day, usd: Number(spend.usd.toFixed(4)) });

// A miner's listed price in USD, from the node's record of it in micro-USDC, or null where that cannot be read.
const listedUsd = (v) => (/^\d+$/.test(String(v ?? "")) ? Number(v) / 1e6 : null);

// Registration state and listed price are read from the node and cached, so provenance shows whether the miner was
// routable. A record without a readable price is asked for again soon: until then each call reserves the maximum.
const registrations = new Map();
export async function registration(minerId, node = config().node) {
  if (!minerId) return { activation: "not registered", routable: false };
  const key = `${node}|${minerId}`;
  const hit = registrations.get(key);
  if (hit && Date.now() - hit.at < (hit.value.priceUsd == null ? 30_000 : 600_000)) return hit.value;
  let value = { activation: "unknown", routable: null, priceUsd: null };
  try {
    const r = await fetch(`${node}/api/miners/${minerId}`, { signal: AbortSignal.timeout(5000) });
    const m = (await r.json())?.miner;
    if (m && Number(m.registration_id) === Number(minerId))
      value = {
        activation: m.activation_status,
        slug: m.slug,
        routable: (m.validation || []).some((v) => v.routable),
        yaml: m.yaml_url,
        priceUsd: listedUsd(m.min_price_usdc),
      };
  } catch {}
  registrations.set(key, { at: Date.now(), value });
  return value;
}

let epochCache = { at: 0, value: null };
export async function epoch(node = config().node) {
  if (Date.now() - epochCache.at < 120_000) return epochCache.value;
  try {
    const r = await fetch(`${node}/api/epoch`, { signal: AbortSignal.timeout(4500) });
    const e = (await r.json()).current_epoch;
    epochCache = { at: Date.now(), value: Number.isInteger(e) ? e : null };
  } catch {
    epochCache = { at: Date.now(), value: null };
  }
  return epochCache.value;
}

async function readBody(res, limit = 2_000_000) {
  const text = await bounded(res.body, limit);
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const cache = new Map();
const cacheKey = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

// The engine result envelope shared by the node (escrow) and the Anjoman account (key mode).
// The node's public record of one billed call. It answers once the call's epoch is recorded.
export const receiptUrl = (receipt, node) =>
  /^0x[0-9a-fA-F]{16,128}$/.test(receipt?.receipt_hash) && Number.isSafeInteger(receipt?.epoch_id) && node.startsWith("https://")
    ? `${node}/v1/blocks/${receipt.epoch_id}/deliveries/${receipt.receipt_hash}`
    : null;

function engineAnswer(body) {
  const b = body?.result && typeof body.result === "object" && "result" in body.result && !("evaluation" in body.result && "verdict" in body.result) ? body.result : body;
  return {
    data: b?.result,
    minerId: b?.miner_id ?? null,
    minerName: b?.miner_name ?? null,
    intent: b?.intent ?? null,
    costUsd: typeof b?.cost_usd === "number" ? b.cost_usd : null,
    payments: Array.isArray(b?.payments) ? b.payments.slice(0, 8) : null,
    signalHash: b?.signal_hash ?? null,
    fulfillment: b?.fulfillment ?? null,
    fieldStatus: b?.field_status ?? null,
    resultShape: b?.result_shape ?? null,
    warnings: b?.warnings ?? null,
    receipt: body?.receipt ?? null,
  };
}

function directUrl(miner, payload) {
  const url = new URL(miner.direct);
  if ((miner.method || "GET") === "GET")
    for (const [k, v] of Object.entries(payload || {})) if (v != null && v !== "") url.searchParams.set(k, v);
  return url;
}

async function viaDirect(miner, payload, timeout) {
  const url = directUrl(miner, payload);
  const res = await fetch(url, {
    method: miner.method || "GET",
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
    headers: { accept: "application/json", "user-agent": `TelegraphCascade/3 (+${siteUrl()})` },
    ...(miner.method === "POST"
      ? { headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(payload) }
      : {}),
  });
  const body = await readBody(res);
  const whole = res.ok ? "" : typeof body === "string" ? body : JSON.stringify(body ?? "");
  return { status: res.status, ok: res.ok && body && typeof body === "object", answer: { data: body }, url, error: AI_ERROR.test(whole) ? plainError(whole, res.status) : null };
}

async function viaEscrow(c, miner, request, timeout, sent) {
  const path = `/engine/v1/ask/${encodeURIComponent(miner.id)}`;
  const send = (headers = {}) =>
    fetch(c.node + path, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(timeout),
      headers: { "content-type": "application/json", accept: "application/json", ...headers },
      body: JSON.stringify(request),
    });
  let res = await send();
  let paid = null;
  if (res.status === 402) {
    const challenge = escrowChallenge(res.headers, await readBody(res, 64_000));
    if (!challenge) return { status: 402, ok: false, error: "No escrow payment offered by the node", path };
    if (challenge.priceUsd > c.maxAskUsd)
      return { status: 402, ok: false, error: `Refused by our budget: miner price $${challenge.priceUsd} exceeds CASCADE_MAX_ASK_USD`, path };
    const refused = charge(challenge.priceUsd, c);
    if (refused) return { status: 429, ok: false, error: `Refused by our budget: ${refused}`, path };
    paid = challenge.priceUsd;
    sent.paid = true;
    res = await send({ "X-PAYMENT": escrowHeader(challenge, c.privateKey) });
    if (!res.ok) adjust(-paid);
  }
  const body = await readBody(res);
  const receipt = decode64(res.headers.get("x-payment-response") || res.headers.get("payment-response") || "");
  const answer = engineAnswer(body);
  answer.receipt = receipt || answer.receipt;
  return {
    reached: true,
    status: res.status,
    ok: res.ok,
    answer,
    path,
    // A request the node did not serve is not billed.
    authorisedUsd: res.ok ? paid : null,
    error: res.ok ? null : fromTelegraph(res.status, body),
  };
}

async function viaKey(c, miner, request, timeout, sent, listed, until) {
  const path = `/engine/ask/${encodeURIComponent(miner.id)}`;
  // The key path has no price challenge, so the listed price is checked here, before anything is sent.
  if (listed > c.maxAskUsd)
    return { status: 402, ok: false, error: `Refused by our budget: miner price $${listed} exceeds CASCADE_MAX_ASK_USD`, path };
  const price = listed ?? c.maxAskUsd;
  let turnedAway = null;
  for (let go = 0; go < 2; go++) {
    if (!(await opening(c, until)))
      return turnedAway ?? { status: 429, ok: false, error: `Not sent: Telegraph allows a key ${KEY_LIMIT} requests a minute and none was free in the time this run had`, path };
    const refused = charge(price, c);
    if (refused) return turnedAway ?? { status: 429, ok: false, error: `Refused by our budget: ${refused}`, path };
    sent.paid = true;
    const res = await fetch(c.api + path, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(Math.max(1, Math.ceil(Math.min(timeout, until - Date.now())))),
      headers: { authorization: `Bearer ${c.apiKey}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(request),
    });
    const body = await readBody(res);
    const answer = engineAnswer(body);
    // A failed request is not charged. A successful one is counted at what it cost, or else at what was reserved.
    adjust((res.ok ? answer.costUsd ?? price : answer.costUsd ?? 0) - price);
    const result = { reached: true, status: res.status, ok: res.ok, answer, path, error: res.ok ? null : fromTelegraph(res.status, body) };
    if (res.status !== 429) return result;
    turnedAway = result;
    minuteUsed(c);
  }
  return turnedAway;
}

const redact = (payload) =>
  Object.fromEntries(
    Object.entries(payload || {}).map(([k, v]) => [k, typeof v === "string" && v.length > 400 ? v.slice(0, 400) + "…" : v]),
  );

// A request that times out is tried once more, never past the time the caller has left.
const MIN_RETRY_MS = 3_000;
const limit = new AsyncLocalStorage();
/** Run `fn` so that no miner request inside it waits beyond `ms` from now. */
export const withDeadline = (ms, fn) => limit.run(Date.now() + ms, fn);
// Node's fetch gives up on connecting after 10 seconds and reports only "fetch failed"; that is a timeout too.
const isTimeout = (e) => e?.name === "TimeoutError" || e?.cause?.name === "TimeoutError" || /^UND_ERR_(CONNECT|HEADERS|BODY)_TIMEOUT$/.test(e?.cause?.code || "");

/**
 * Ask one named miner. `miner` comes from the capability registry (id, slug, endpoint, method, direct URL).
 * `keep(data)` decides whether an answer is worth caching: a miner can answer 200 with a body that cannot be used.
 * Returns { ok, data, provenance }. Never throws for network or miner failures; the failure is part of provenance.
 */
export async function ask(miner, payload, { question = "", timeout = 25_000, deadline = Infinity, env = process.env, useCache = true, keep = null } = {}) {
  const c = config(env);
  // A capability without a miner id has nothing for the node to route, so it is asked at its own endpoint or not at all.
  const mode = miner.id ? transport(env) : c.allowDirect ? "direct-endpoint" : "none";
  const request = { method: miner.method || "GET", endpoint: miner.endpoint, payload };
  const key = cacheKey([miner.id, request]);
  if (useCache && cache.has(key) && Date.now() - cache.get(key).at < (miner.ttl || 900) * 1000)
  {
    const hit = cache.get(key).value;
    return { ...hit, provenance: { ...hit.provenance, cached: true }, cached: true };
  }
  const started = Date.now();
  const [reg, ep] = await Promise.all([registration(miner.id, c.node), epoch(c.node)]);
  const until = Math.min(deadline, limit.getStore() ?? Infinity);
  let result,
    used = mode,
    attempts = 0;
  // Set once a request that costs money has gone out. It is not repeated: the first may still be charged.
  const sent = { paid: false };
  const once = async (wait) => {
    used = mode;
    result = undefined;
    if (mode === "none") result = { ok: false, status: 0, error: miner.id ? "Telegraph credentials are not configured" : "Not registered on Telegraph, and direct requests are off" };
    else if (mode === "telegraph-key") result = await viaKey(c, miner, request, wait, sent, reg.priceUsd, until);
    else if (mode === "telegraph-escrow") result = await viaEscrow(c, miner, request, wait, sent);
    // A miner that the node cannot route yet (pending validation) is asked at its registered endpoint, labelled as such.
    if (result && !result.ok && mode.startsWith("telegraph") && reg.routable === false && c.allowDirect) {
      used = "direct-endpoint";
      result = { ...(await viaDirect(miner, payload, wait)), fallbackFrom: mode, fallbackReason: result.error };
    }
    if (mode === "direct-endpoint") result = await viaDirect(miner, payload, wait);
  };
  while (attempts < 2) {
    const left = until - Date.now();
    if (attempts && left < MIN_RETRY_MS) break;
    attempts++;
    try {
      if (left <= 0) throw Object.assign(Error("Timed out"), { name: "TimeoutError" });
      await once(Math.ceil(Math.min(timeout, left)));
      break;
    } catch (e) {
      result = { ok: false, status: 0, reached: sent.paid, error: plainError(isTimeout(e) ? "Timed out" : e?.message || e).slice(0, 200) };
      if (!isTimeout(e) || sent.paid) break;
    }
  }
  const a = result.answer || {};
  if (result.ok && a.data?.status === "unavailable" && a.data?.error)
    result = { ...result, ok: false, error: plainError(`Source unavailable: ${wordsOf(a.data.message || a.data.error)}`, result.status).slice(0, 180) };
  const provenance = {
    id: "call_" + key.slice(0, 10) + "_" + started.toString(36),
    question: String(question).slice(0, 500),
    miner: { id: miner.id, slug: miner.slug, name: miner.name, builder: miner.builder || null, docs: miner.docs || null },
    intent: miner.intent,
    endpoint: miner.endpoint,
    request: redact(payload),
    transport: used,
    // True only if the request was sent to Telegraph. One stopped here first, for a limit or a price, was not.
    routedThroughTelegraph: used.startsWith("telegraph") && Boolean(result.reached),
    ...(result.fallbackFrom ? { fallbackFrom: result.fallbackFrom, fallbackReason: plainError(result.fallbackReason) } : {}),
    node: used.startsWith("telegraph") ? (used === "telegraph-key" ? c.api : c.node) + (result.path || "") : null,
    url: used === "direct-endpoint" && result.url ? result.url.origin + result.url.pathname : null,
    registration: { activation: reg.activation, routable: reg.routable },
    telegraphEpoch: ep,
    startedAt: new Date(started).toISOString(),
    latencyMs: Date.now() - started,
    attempts,
    httpStatus: result.status,
    ok: !!result.ok,
    error: result.ok ? null : plainError(result.error || `HTTP ${result.status}`, result.status),
    costUsd: a.costUsd ?? (used.startsWith("telegraph") ? result.authorisedUsd ?? null : 0),
    receipt: a.receipt || null,
    receiptUrl: used.startsWith("telegraph") ? receiptUrl(a.receipt, c.node) : null,
    signalHash: a.signalHash || null,
    answeredBy: a.minerId ? { id: a.minerId, name: a.minerName } : null,
    // A failed call's extras can repeat the raw error, so they are not passed on.
    fulfillment: (result.ok && a.fulfillment) || null,
    warnings: (result.ok && a.warnings) || null,
  };
  const value = { ok: !!result.ok && a.data != null, data: result.ok ? a.data ?? null : null, provenance };
  if (value.ok && (!keep || keep(value.data))) cache.set(key, { at: Date.now(), value });
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  return value;
}
