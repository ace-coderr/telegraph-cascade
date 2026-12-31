// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// POST /api/situation { text: "I sell strawberries at a roadside stand", answers?: [{ q, a }], domain?: "example.com.au" }
// What the person relies on and who relies on them, asked live of two miners, beside what is on record, sourced delays and public DNS.
import { transport, withDeadline } from "./_lib/telegraph.js";
import { hasWords, situation, statesIn } from "./_lib/situation.js";
import { cleanDomain } from "./_lib/footprint.js";
import { input, send } from "./_lib/io.js";
import { COST, VISITOR_SITUATIONS, WRITES, whyNot, withBudget } from "./_lib/budget.js";
import { nearby, townIn } from "./_lib/conditions.js";
import { visitorOf } from "./_lib/limits.js";
import { answeredBefore, exampleStore, idOf, keptAs, recall, remember } from "./_lib/saved-answers.js";
import { keptExample } from "./_lib/example-runs.js";
import { isExample } from "../public/examples.js";

export const config = { maxDuration: 45 };

// The same question sent again while it is still being answered waits for that answer and is not paid for twice.
const asking = new Map();

/** What one question may cost, and whose run it is. */
async function planFor(req, asked) {
  const { text, answers, domain } = asked;
  const said = [text, ...answers.map((a) => a.a)];
  const states = statesIn(said.join(". "));
  const cost = (domain ? COST.situationDns : COST.situation) + (states.length ? COST.conditions : 0);
  const visitor = visitorOf(req, new Date().toISOString().slice(0, 10), process.env);
  // Answers to the follow-ups on words already answered do not use one of the visitor's runs. The money still counts.
  const first = { text, answers: [], domain };
  const followUp = answers.length && (await answeredBefore(first)) ? idOf(first) : null;
  const writes = WRITES.situation + (isExample(asked) ? WRITES.example : 0);
  return { said, states, cost, options: { visitor, followUp, writes } };
}

/** Asks, within one sum set aside: the two miners, and the storm risk and price the page will read next. */
async function paidFor(req, asked) {
  const { said, states, cost, options } = await planFor(req, asked);
  return withBudget(
    cost,
    async () => {
      const [found] = await Promise.all([
        situation(asked),
        states.length ? nearby(states[0], townIn(states[0], said.join(" ")) || "", process.env, { within: true }).catch(() => null) : null,
      ]);
      // An example's answer is written by the store that decides whether it is better than the one already kept.
      if (found.ok && !isExample(asked)) await remember(asked, found);
      return found;
    },
    process.env,
    { ...options, unanswered: (found) => !found.ok },
  );
}

const answered = (result) => (result.heard || []).filter((h) => h.usable).length;
/** An example's answer, saved or new. See example-runs.js for when each is used. */
const example = (req, asked) =>
  keptExample({
    ...exampleStore(asked),
    env: process.env,
    blocked: async () => {
      const { cost, options } = await planFor(req, asked);
      return whyNot(cost, process.env, options);
    },
    run: async () => {
      const done = await paidFor(req, asked);
      return done.ran ? { value: done.value, ok: done.value.ok } : { refused: done.message };
    },
    worse: (value, saved) => answered(value) < answered(saved),
  });
// Past a day, what was true when it was read may not be now, so it is left out of an older answer.
const withoutNow = (result, why) => ({ ...result, grid: null, gridRoutes: [], delays: {}, news: null, older: why });

async function handle(req, res) {
  const query = new URL(req.url, "http://x").searchParams;
  // GET ?near=SA&place=Mount%20Gambier : what to watch there now. Kept for hours and shared, so it is rarely paid for.
  // `place` is a town from a fixed list. What the person wrote is never put in an address, where it could be logged.
  // With `kept`, which a saved example answer asks for, only what is already saved is read and nothing is paid.
  if (req.method === "GET" && query.has("near")) {
    const now = await nearby(query.get("near").toUpperCase(), (query.get("place") || "").slice(0, 40), process.env, { keptOnly: query.has("kept") });
    return now ? send(res, { ok: true, now }) : send(res, { ok: false, error: "Give an Australian state or territory, such as SA." }, 400);
  }
  if (req.method !== "POST") return send(res, { ok: true, usage: `POST { text: what you do, in your own words (5 to 300 characters), answers?: [{ q, a }], domain?: website domain }. Asks two miners, AEMO notices and port wait where relevant, recent incident news (#6762) for a named carrier, host or supplier outside saved maps, and optional domain checks via Countersign Enrich (#6763) and SkyClaim DNS (#6769): up to 0.08 test USDC (0.10 with a domain). Up to ${VISITOR_SITUATIONS} new questions a day for each visitor; the same question within three hours is answered from what was saved. The page's example sentences are answered from what was saved for a day, and from the last saved answer for up to a week when a new run is refused or does not work.` });
  let b;
  try {
    b = await input(req);
  } catch {
    return send(res, { ok: false, error: "Invalid request" }, 400);
  }
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (text.length < 5 || text.length > 300) return send(res, { ok: false, error: "Describe what you do in 5 to 300 characters." }, 400);
  // Words that describe nothing are said to be so. Asking again would not help, so this reads like a limit, with no retry.
  const vague = "Cascade could not tell what you do from those words. Say it in a few plain ones, such as: I run a small cafe in Hobart.";
  // Punctuation, emoji and numbers alone cannot describe a situation. Refuse them before any AI service is asked or paid.
  if (!hasWords(text)) return send(res, { ok: false, limited: vague, error: vague }, 422);
  const rawDomain = typeof b.domain === "string" ? b.domain.trim() : "";
  if (b.domain != null && typeof b.domain !== "string") return send(res, { ok: false, error: "Enter a website domain like example.com.au, or leave it blank." }, 400);
  const domain = rawDomain ? cleanDomain(rawDomain) : "";
  if (rawDomain && !domain) return send(res, { ok: false, error: "Enter a website domain like example.com.au, or leave it blank." }, 400);
  const answers = (Array.isArray(b.answers) ? b.answers.filter((a) => a && typeof a.q === "string" && typeof a.a === "string").slice(0, 4) : []).map((a) => ({ q: a.q.slice(0, 120), a: a.a.slice(0, 80) }));
  const asked = { text, answers, domain };
  if (isExample(asked)) {
    const got = await example(req, asked);
    if (got.refused) return send(res, { ok: false, limited: got.refused, error: got.refused }, 429);
    if (got.result && !got.isNew) return send(res, { ...(got.why ? withoutNow(got.result, got.why) : got.result), ok: true });
    return reply(res, got.result || got.value, vague);
  }
  // A question already answered in the last few hours is shown again: nothing is paid and no run is used.
  const kept = await recall(asked);
  if (kept) return send(res, { ok: true, ...kept });
  const id = keptAs(asked);
  if (!asking.has(id)) asking.set(id, paidFor(req, asked).finally(() => asking.delete(id)));
  const done = await asking.get(id);
  if (!done.ran) return send(res, { ok: false, limited: done.message, error: done.message }, 429);
  return reply(res, done.value, vague);
}
/** What a run that was just made is answered with. */
function reply(res, value, vague) {
  if (!value) return send(res, { ok: false, error: "That run did not work. Try again in a minute." }, 502);
  const { ok, unclear, ...rest } = value;
  if (unclear) return send(res, { ok: false, limited: vague, error: vague }, 422);
  send(res, ok ? { ok, ...rest } : { ok, error: `Neither ${transport().startsWith("telegraph") ? "Telegraph" : "AI"} service gave an answer that could be read. Try again in a minute.`, ...rest }, ok ? 200 : 502);
}
export default (req, res) => withDeadline(38_000, () => handle(req, res));
