// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// GET /api/cascade                       index: tracked incidents, discovered candidates, versions
// GET /api/cascade?id=ID[&as_of=DATE]    one cascade; as_of returns only what was published by that date
// GET /api/cascade?id=ID&history=1       versions with what changed between them
// GET /api/cascade?id=ID&trace=NODE      the chain of evidence from the origin to a node
// GET /api/cascade?id=ID&queue=1         claim guard receipt and consequence queue for the saved map
// GET /api/cascade?id=ID&live=1          run the investigation now and stream every question, call and finding (SSE)
import { investigate, seedFor, incidentById } from "./_lib/cascade.js";
import { latest, save, version, candidates, summarise, summaryOf, sharedHistory } from "./_lib/store.js";
import { seedFromCandidate } from "./_lib/discover.js";
import { projectAsOf, applyStanding, stats, pathTo, runFindings } from "../public/core.js";
import { INCIDENTS } from "./_lib/records.js";
import { send } from "./_lib/io.js";
import { MINERS, GAPS } from "./_lib/capabilities.js";
import { takeRun, liveLimits } from "./_lib/limits.js";
import { WRITES, runEstimate, whyNot, withBudget } from "./_lib/budget.js";
import { transport, paced } from "./_lib/telegraph.js";
import { withRereads } from "./_lib/quotes.js";
import { guardClaims, consequenceQueue } from "./_lib/claim-guard.js";
import { stillUnknown } from "./_lib/unknowns.js";

export const config = { maxDuration: 200 };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9-]{3,60}$/;

export async function index() {
  const rows = await Promise.all(
    INCIDENTS.map(async (i) => {
      const g = await summaryOf(i.id);
      return {
        id: i.id,
        organisation: i.organisation,
        title: i.title,
        status: i.status,
        severity: i.severity,
        reportedAt: i.reportedAt,
        updatedAt: i.updatedAt,
        version: g?.version || null,
        generatedAt: g?.generatedAt || null,
        storage: g?.storage || null,
        stats: g?.stats || null,
      };
    }),
  );
  const discovered = await candidates();
  // Discovered incidents that have been investigated open like tracked ones.
  for (const c of discovered.filter((x) => x.status === "investigated")) {
    const g = await summaryOf(c.id);
    if (!g) continue;
    rows.push({
      id: c.id,
      organisation: c.organisation,
      title: c.title,
      status: "Discovered",
      severity: null,
      reportedAt: c.start,
      updatedAt: c.start,
      discovered: true,
      summary: `${c.organisation} (ASX: ${c.asx}) told the ASX on ${c.start}: "${c.title}". Found by the monitor from coverage: "${c.lead?.title || "headline"}".`,
      version: g.version,
      generatedAt: g.generatedAt,
      storage: g.storage,
      stats: g.stats,
    });
  }
  return {
    ok: true,
    transport: transport(),
    incidents: rows,
    discovered,
    capabilities: Object.values(MINERS).map(({ direct, ...m }) => m),
    gaps: GAPS,
    liveLimits: liveLimits(),
  };
}

/** Why an as_of date is refused, or null: it has to be a real day that has begun in Australia. */
export function badDate(asOf, now = new Date()) {
  const s = String(asOf);
  const time = DATE.test(s) ? Date.parse(`${s}T00:00:00Z`) : NaN;
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== s) return "as_of must be a real date, written YYYY-MM-DD";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney" }).format(now);
  return s > today ? `as_of cannot be in the future: today is ${today} in Sydney` : null;
}

export async function getCascade(id, { asOf = null, at = null } = {}) {
  const g = at ? await version(id, at) : await latest(id);
  if (!g) return null;
  if (asOf) return projectAsOf(g, asOf);
  // Maps stored before standings existed get them from their own findings when read.
  const marked = withRereads(g);
  const seen = applyStanding(marked);
  return { ...marked, ...seen, stats: { ...g.stats, ...stats({ ...seen, findings: marked.findings }) } };
}

export default async function handler(req, res) {
  const url = new URL(req.url, "https://cascade.local");
  const id = url.searchParams.get("id");
  try {
    if (!id) return shared(res, await index());
    if (!ID.test(id)) return send(res, { ok: false, error: "Invalid incident id" }, 400);
    if (url.searchParams.has("live")) return stream(req, res, id);
    if (url.searchParams.has("history")) return shared(res, { ok: true, id, history: await sharedHistory(id) });
    const asOf = url.searchParams.get("as_of");
    const wrong = asOf ? badDate(asOf) : null;
    if (wrong) return send(res, { ok: false, error: wrong }, 400);
    const at = url.searchParams.get("version");
    const g = await getCascade(id, { asOf, at });
    if (!g) return send(res, { ok: false, error: "No cascade for this incident yet" }, 404);
    if (url.searchParams.has("queue")) return shared(res, { ok: true, id, guard: guardClaims(g), queue: consequenceQueue(g) });
    const trace = url.searchParams.get("trace");
    if (trace) {
      const node = g.nodes.find((n) => n.id === trace);
      if (!node) return send(res, { ok: false, error: `Not found: this map has no "${trace.slice(0, 80)}". GET /api/cascade?id=${id} lists every node and its id.` }, 404);
      return send(res, { ok: true, id, node, chain: pathTo(g, trace) });
    }
    return shared(res, { ok: true, ...g, stillUnknown: stillUnknown(g) });
  } catch (e) {
    return send(res, { ok: false, error: "Cascade unavailable" }, 500);
  }
}

// Saved maps change at most a few times a day, so the CDN answers for 15 minutes before asking again.
function shared(res, body) {
  res.setHeader("cache-control", "public, max-age=0, s-maxage=900, stale-while-revalidate=3600");
  return send(res, body, 200, { cache: true });
}

// Server-sent events: the map grows as answers arrive. Limits keep one run inside the function's time.
async function stream(req, res, id) {
  const inc = incidentById(id);
  const cand = inc ? null : (await candidates()).find((c) => c.id === id);
  if (!inc && !cand) return send(res, { ok: false, error: "Unknown incident" }, 404);
  res.statusCode = 200;
  res.setHeader("content-type", "text/event-stream; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-accel-buffering", "no");
  const write = (type, data) => {
    try {
      res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {}
  };
  let closed = false;
  req.on?.("close", () => (closed = true));
  write("hello", { id, transport: transport(), at: new Date().toISOString() });
  // The spending limit is looked at first, so a run it refuses does not use up one of the visitor's live runs.
  const before = await latest(id);
  const cost = runEstimate(before);
  const short = await whyNot(cost);
  const run = short ? { ok: false, message: short } : await takeRun(req);
  if (!run.ok) {
    write("result", { graph: before, limited: run.message });
    return res.end();
  }
  const seed = inc ? seedFor(inc) : seedFromCandidate(cand);
  try {
    const done = await withBudget(
      cost,
      () =>
        investigate(seed, {
          previous: before,
          // With an account key, requests are spaced to Telegraph's limit, so a large map takes minutes.
          limits: { budgetMs: paced() ? 150_000 : 60_000, maxCalls: 90 },
          onEvent: (e) => !closed && write(e.type, e),
        }),
      process.env,
      { writes: WRITES.map },
    );
    if (!done.ran) {
      write("result", { graph: before, limited: done.message });
      return res.end();
    }
    const graph = done.value;
    let saved = null;
    try {
      saved = await save(graph);
    } catch {}
    const kept = saved?.kept || null;
    // A run that is not saved still says what it found. It goes to this visitor only and is not stored.
    const found = kept ? runFindings(kept.map, graph, { reason: kept.reason }) : null;
    write("result", { graph: withRereads(kept?.map || graph), kept: kept?.reason || null, found, change: saved?.change || null, previous: saved?.previous || null, transport: summarise(graph.calls) });
  } catch {
    // Ending the stream without a result leaves the saved map on screen.
  }
  res.end();
}
