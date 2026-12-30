// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// The same question, asked again within a few hours, gets the answer already paid for. The example sentences on the
// page keep theirs for a day. Nothing a person wrote is
// stored: the file is named by a keyed fingerprint of the question, and holds the answer encrypted with a key made
// from the question, with their words, answers and domain taken out first.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { put } from "@vercel/blob";
import { readState } from "./blob.js";
import { VERSION } from "./situation.js";
import { plainError } from "../../public/core.js";
import { isExample } from "../../public/examples.js";

export const KEPT_FOR = 3 * 3_600_000;
// With one miner silent, the answer is half of what was asked for, so it is asked again sooner.
export const PARTIAL_FOR = 10 * 60_000;
// An example sentence is pressed by many visitors, so its readable answer is kept a day, with one miner or two.
export const EXAMPLE_KEPT_FOR = 24 * 3_600_000;

const memory = new Map();
export const forget = () => memory.clear();

const plain = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").replace(/[.!?\s]+$/, "").trim();
const secretOf = (env) => env.CRON_SECRET || env.BLOB_READ_WRITE_TOKEN || "cascade";
const keyed = (env, label, question) => createHmac("sha256", secretOf(env)).update(`${label}|${question}`).digest();

/** What makes two questions the same: the words, the answers given and the domain, ignoring case and spacing. */
function fingerprint({ text, answers = [], domain = "" }, env) {
  const question = JSON.stringify([plain(text), answers.map((a) => [plain(a.q), plain(a.a)]), plain(domain)]);
  // A saved answer belongs to one version of the question asked and of the answer's form. The count of follow-ups
  // does not (`asked`), so a new version gives nobody a fresh set of them.
  // An example's answer is kept apart, so the same words typed another way are a visitor's own and keep the usual hours.
  const versioned = `${VERSION}|${isExample({ text, answers, domain }) ? "example|" : ""}${question}`;
  const hex = (q) => keyed(env, "name", q).toString("hex").slice(0, 32);
  return { id: hex(versioned), key: keyed(env, "key", versioned), asked: hex(question) };
}
export const idOf = (asked, env = process.env) => fingerprint(asked, env).asked;
/** The name the answer to exactly this is kept under. */
export const keptAs = (asked, env = process.env) => fingerprint(asked, env).id;
const file = (id) => `cascade/answers/${id}.json`;

/** A stored answer, read for the question it belongs to, or null. */
function unseal(asked, kept, env) {
  const { key } = fingerprint(asked, env);
  try {
    const open = createDecipheriv("aes-256-gcm", key, Buffer.from(kept.iv, "base64"));
    open.setAuthTag(Buffer.from(kept.tag, "base64"));
    const result = JSON.parse(Buffer.concat([open.update(Buffer.from(kept.data, "base64")), open.final()]).toString());
    return {
      ...result,
      about: asked.text,
      answers: asked.answers || [],
      domain: asked.domain || "",
      dns: result.dns && { ...result.dns, domain: asked.domain, ...(result.dns.checks ? { checks: result.dns.checks.map((c) => (c.reason ? { ...c, reason: plainError(c.reason) } : c)) } : {}) },
      ...(result.news?.reason ? { news: { ...result.news, reason: plainError(result.news.reason) } } : {}),
      calls: result.calls.map((c) => ({ ...c, cached: true, ...(c.error ? { error: plainError(c.error, c.httpStatus) } : {}), ...(c.fallbackReason ? { fallbackReason: plainError(c.fallbackReason) } : {}) })),
      reusedAt: kept.at,
    };
  } catch {
    return null;
  }
}

/** The saved answer for this question, or null. */
export async function recall(asked, env = process.env, now = Date.now()) {
  const { id } = fingerprint(asked, env);
  try {
    const kept = env.BLOB_READ_WRITE_TOKEN ? await readState(file(id)) : memory.get(file(id));
    return kept && now < kept.until ? unseal(asked, kept, env) : null;
  } catch {
    return null;
  }
}

/** How an example's answer is kept, for the store that also shows it when it is more than a day old. */
export const exampleStore = (asked, env = process.env) => ({
  name: file(fingerprint(asked, env).id),
  open: (stored) => unseal(asked, stored, env),
  seal: (result, now) => sealed(asked, result, env, now),
});

/** Whether this question was answered in the last day, however long its answer is shown for. */
export async function answeredBefore(asked, env = process.env, now = Date.now()) {
  const { id } = fingerprint(asked, env);
  try {
    const kept = env.BLOB_READ_WRITE_TOKEN ? await readState(file(id)) : memory.get(file(id));
    return !!kept && now - Date.parse(kept.at) < 24 * 3_600_000;
  } catch {
    return false;
  }
}

/** Keeps an answer for its question. Never throws: an answer that cannot be kept is simply asked for again. */
export async function remember(asked, result, env = process.env, now = Date.now()) {
  const { id } = fingerprint(asked, env);
  try {
    const kept = sealed(asked, result, env, now);
    if (!env.BLOB_READ_WRITE_TOKEN) {
      if (memory.size > 200) memory.clear();
      return void memory.set(file(id), kept);
    }
    await put(file(id), JSON.stringify(kept), { access: "private", contentType: "application/json", allowOverwrite: true, abortSignal: AbortSignal.timeout(8000) });
  } catch {}
}

/** What is written for an answer: encrypted, with the person's words taken out first. */
function sealed(asked, result, env, now) {
  const { key } = fingerprint(asked, env);
  const { about, answers, domain, ok, ...rest } = result;
  const stored = {
    ...rest,
    dns: rest.dns && { ...rest.dns, domain: undefined },
    // A call record repeats the question it was sent, so that is left out.
    calls: (rest.calls || []).map(({ question, request, ...c }) => c),
  };
  const iv = randomBytes(12);
  const seal = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([seal.update(JSON.stringify(stored)), seal.final()]);
  const full = (rest.heard || []).every((h) => h.usable);
  return { at: new Date(now).toISOString(), until: now + (isExample(asked) ? EXAMPLE_KEPT_FOR : full ? KEPT_FOR : PARTIAL_FOR), iv: iv.toString("base64"), tag: seal.getAuthTag().toString("base64"), data: data.toString("base64") };
}
