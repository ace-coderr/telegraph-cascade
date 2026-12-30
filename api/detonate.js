// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// GET  /api/detonate                 targets with evidence, scenario definitions and observed propagation lags
// GET  /api/detonate?recovery=<target>   how long an online service's outage might last, from Backcast (free)
// POST /api/detonate                 { target, durationHours: 24|168|720, scenario: best|baseline|worst, contract?, states?: [], backupHours? }
// states and backupHours apply to power grid targets: where you operate, and how long your backup power lasts.
import { withDeadline } from "./_lib/telegraph.js";
import { detonate, refusal, asksNoMiner, targets, referenceLags, SCENARIOS, ruleFor } from "./_lib/detonate.js";
import { input, send } from "./_lib/io.js";
import { covered, recovery } from "./_lib/recovery.js";
import { COST, WRITES, paid, whyNot, withBudget } from "./_lib/budget.js";
import { keptExample } from "./_lib/example-runs.js";
import { builtInExample, datedSim } from "./_lib/example-sims.js";
import { addConditions } from "./_lib/conditions.js";
import { plainError } from "../public/core.js";

export const config = { maxDuration: 60 };

async function handle(req, res) {
  if (req.method !== "POST") {
    const asked = new URL(req.url, "https://cascade.local").searchParams.get("recovery");
    if (asked !== null) {
      if (!covered(asked)) return send(res, { ok: false, error: "Backcast has no figures for that target" }, 404);
      const r = await recovery(asked).catch(() => null);
      if (!r) return send(res, { ok: false, error: "Backcast could not be read just now" }, 502);
      res.setHeader("cache-control", "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400");
      return send(res, { ok: true, recovery: r }, 200, { cache: true });
    }
    const t = targets();
    res.setHeader("cache-control", "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400");
    return send(res, {
      ok: true,
      simulation: true,
      targets: t.map((x) => ({ id: x.id, name: x.name, kind: x.kind, organisations: x.domains?.length || null, evidence: x.evidence !== false, recovery: covered(x.id), rules: Object.fromEntries(Object.keys(SCENARIOS).map((k) => [k, ruleFor(x, k)])), ...(x.states ? { states: x.states } : {}) })),
      scenarios: SCENARIOS,
      durations: [24, 168, 720],
      lags: referenceLags().summary,
    }, 200, { cache: true });
  }
  let body;
  try {
    body = await input(req);
  } catch {
    return send(res, { ok: false, error: "Invalid request" }, 400);
  }
  const { target, durationHours = 168, scenario = "baseline", contract = "", states = [], backupHours = 0, kept = false, example = false } = body;
  if (typeof target !== "string" || target.length > 80 || (contract && typeof contract !== "string"))
    return send(res, { ok: false, error: "target must be a string of at most 80 characters" }, 400);
  if (![24, 168, 720].includes(Number(durationHours)) || !SCENARIOS[scenario])
    return send(res, { ok: false, error: "durationHours must be 24, 168 or 720; scenario best, baseline or worst" }, 400);
  if (!Array.isArray(states) || states.length > 8 || states.some((s) => typeof s !== "string") || !(Number(backupHours) >= 0 && Number(backupHours) <= 720))
    return send(res, { ok: false, error: "states must be a list of at most 8 state codes; backupHours a number from 0 to 720" }, 400);
  // Said before the day's budget is touched, so a refused request costs nothing and uses no run.
  const why = refusal({ target, states });
  if (why) return send(res, { ok: false, error: why }, 400);
  try {
    const run = () => detonate({ target, durationHours: Number(durationHours), scenario, contract: String(contract || "").slice(0, 2000), states, backupHours: Number(backupHours) });
    const free = asksNoMiner({ target, contract });
    // A pressed example keeps what it found. A visitor's own run, with the same choices or others, is never saved.
    const name = example === true && !free && paid() && builtInExample({ target, durationHours, scenario, contract, states, backupHours });
    if (name) return sendExample(res, await keptRun(name, run));
    const done = free ? { ran: true, value: await run() } : await withBudget(COST.detonate, run);
    if (!done.ran) return send(res, { ok: false, limited: done.message, error: done.message }, 429);
    // `kept`, which the free example sends, shows only a price and storm reading already saved.
    return send(res, { ok: true, result: await addConditions(done.value, process.env, { keptOnly: free && kept === true }) });
  } catch (e) {
    return send(res, { ok: false, error: plainError(e.message || e).slice(0, 200) }, 400);
  }
}
const unanswered = (graph) => graph.calls.filter((c) => c.ok === false).length;
const keptRun = (name, run) =>
  keptExample({
    name,
    env: process.env,
    open: (stored) => stored.result || null,
    seal: (result) => ({ result }),
    blocked: () => whyNot(COST.detonate, process.env, { writes: WRITES.other + WRITES.example }),
    run: async () => {
      const done = await withBudget(COST.detonate, run, process.env, { writes: WRITES.other + WRITES.example });
      return done.ran ? { value: done.value, ok: unanswered(done.value) < done.value.calls.length } : { refused: done.message };
    },
    worse: (value, saved) => unanswered(value) > unanswered(saved),
  });
function sendExample(res, got) {
  if (got.refused) return send(res, { ok: false, limited: got.refused, error: got.refused }, 429);
  if (got.result) return send(res, { ok: true, result: datedSim(got.result, got) });
  return got.value ? send(res, { ok: true, result: got.value }) : send(res, { ok: false, error: "That run did not work. Try again in a minute." }, 502);
}
export default (req, res) => withDeadline(50_000, () => handle(req, res));
