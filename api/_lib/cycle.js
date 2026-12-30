// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// One autonomous intelligence cycle, run by the scheduler without a person starting it:
// discover new incidents, re-investigate tracked cascades, keep every version, and send signed change sets.
import { createHmac } from "node:crypto";
import { investigate, seedFor } from "./cascade.js";
import { discoverIncidents, seedFromCandidate } from "./discover.js";
import { save, candidates, saveCandidates, latest, turnOrder, saveTurn } from "./store.js";
import { INCIDENTS } from "./records.js";
import { isMaterial, plainError } from "../../public/core.js";
import { allowanceLeft, paced, PRICE_USD } from "./telegraph.js";
import { runEstimate } from "./budget.js";

// The job leaves out the DNS cross-check (#6769): the day's limit is tight, and notice checks need what the maps leave.
// Live runs keep it.

// Headline topics and up to six ASX lookups.
const DISCOVERY_USD = 0.1;
// Chains are followed further in a live run than here. These keep one map from taking the day, so that notice checks
// still run: a map goes no deeper than this, and no map after the first may use the money held back for the checks.
const DEPTH = 6;
const NOTICE_USD = 0.25;

export async function runCycle({ maxCascades = 2, env = process.env, transport = fetch, now = Date.now() } = {}) {
  const started = Date.now();
  // With an account key requests are spaced to Telegraph's limit, so a map takes minutes. The times keep the whole
  // job, notice checks included, inside the function's 300 seconds.
  const slow = paced(env);
  const mapMs = slow ? 150_000 : 35_000;
  const lastStartMs = slow ? 130_000 : 70_000;
  const mapsEndMs = slow ? 220_000 : 105_000;
  const log = [];
  // The map that has waited longest goes first; discovery does not eat into what it may need.
  const order = await turnOrder(INCIDENTS.map((i) => i.id));
  const first = runEstimate(await latest(order[0]));
  // 1. Discovery. A candidate needs the company's own ASX notice.
  const known = await candidates();
  let found = [];
  const left = allowanceLeft();
  if (left < DISCOVERY_USD) log.push({ step: "discover", skipped: "Not enough of today's spending limit is left." });
  else if (first <= left && left - first < DISCOVERY_USD) log.push({ step: "discover", skipped: `Kept for ${order[0]}, whose turn it is.` });
  else
    try {
      const d = await discoverIncidents({ env });
      found = d.candidates.filter((c) => !known.some((k) => k.id === c.id));
      log.push({ step: "discover", checked: d.checked, found: found.length });
      if (found.length) await saveCandidates([...found, ...known].slice(0, 40));
    } catch (e) {
      log.push({ step: "discover", error: plainError(e.message || e) });
    }
  // 2. Re-investigate tracked cascades in turn, plus the newest discovery.
  const queue = order.map((id) => seedFor(INCIDENTS.find((i) => i.id === id)));
  const fresh = [...found, ...known].find((c) => c.status === "candidate");
  const changes = [];
  let tracked = 0;
  let ran = 0;
  for (const seed of fresh ? [...queue, seedFromCandidate(fresh)] : queue) {
    if (Date.now() - started > lastStartMs) break;
    const isFresh = fresh && seed.id === fresh.id;
    if (!isFresh && tracked >= maxCascades) continue;
    const previous = await latest(seed.id);
    const need = runEstimate(previous);
    if (need > allowanceLeft() + 1e-9) {
      log.push({ step: "skipped", id: seed.id, reason: `May need ${need.toFixed(2)} test USDC and ${allowanceLeft().toFixed(2)} is left today.` });
      continue;
    }
    // The first map may use what was set aside for it. A later one must fit its last run's calls beside the checks.
    const room = ran ? Math.floor((allowanceLeft() - NOTICE_USD + 1e-9) / PRICE_USD) : Infinity;
    const calls = Math.round(need / PRICE_USD);
    if (room < Math.round(calls / 1.5)) {
      log.push({ step: "skipped", id: seed.id, reason: "What is left today is kept for notice checks." });
      continue;
    }
    ran++;
    // A map passed over above keeps its place; one that is run waits behind the others, whatever the result.
    if (!isFresh) {
      tracked++;
      await saveTurn(seed.id, new Date(now).toISOString()).catch((e) => log.push({ step: "turn", id: seed.id, error: plainError(e.message || e) }));
    }
    const graph = await investigate(seed, { previous, limits: { budgetMs: Math.min(mapMs, mapsEndMs - (Date.now() - started)), maxCalls: Math.min(90, calls, room), maxDepth: DEPTH }, env, dnsCheck: false });
    const { change, entry, kept } = await save(graph);
    if (kept) {
      log.push({ step: "kept", id: seed.id, reason: kept.reason, calls: graph.stats.calls });
      continue;
    }
    log.push({ step: "investigate", id: seed.id, version: graph.version, nodes: graph.stats.nodes, calls: graph.stats.calls });
    if (isFresh) {
      fresh.status = "investigated";
      await saveCandidates([...found, ...known].map((c) => (c.id === fresh.id ? fresh : c)));
    }
    if (isMaterial(change)) changes.push(changeRow(seed.id, seed.display, graph.version, change.from, entry.change));
  }
  const webhook = await deliverChanges(changes, env, transport);
  return { ranAt: new Date(now).toISOString(), durationMs: Date.now() - started, log, changes: changes.length, webhook };
}

export const changeRow = (incidentId, organisation, version, previous, change) => ({ incidentId, organisation, version, previous: previous || null, ...change });

/** The exact body and headers of a map-change delivery. The published sample is built here too. */
export function changeDelivery(changes, key, sentAt = new Date().toISOString()) {
  const body = JSON.stringify({ event: "cascade.changed", sentAt, changes });
  return {
    body,
    headers: {
      "content-type": "application/json",
      "x-cascade-event": "cascade.changed",
      "x-cascade-signature-256": "sha256=" + createHmac("sha256", key).update(body).digest("hex"),
    },
  };
}

/** POST the change set to the configured receiver, signed with HMAC-SHA256 over the exact body. */
export async function deliverChanges(changes, env = process.env, transport = fetch) {
  const { CASCADE_WEBHOOK_URL: url, CASCADE_WEBHOOK_SECRET: key } = env;
  if (!url || !key || !changes.length) return "inactive";
  try {
    if (new URL(url).protocol !== "https:") return "invalid destination";
    const { body, headers } = changeDelivery(changes, key);
    const r = await transport(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      body,
      headers,
    });
    await r.body?.cancel?.();
    return r.ok ? "delivered" : "failed";
  } catch {
    return "failed";
  }
}
