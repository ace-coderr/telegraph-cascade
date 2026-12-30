// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Cascade versions. Private Blob storage when linked (history kept, never overwritten), else the baked snapshot.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { get, put } from "@vercel/blob";
import { bounded } from "./io.js";
import { keepReason } from "./guard.js";
import { withCompanyLinks } from "./company-links.js";
import { diff, settle, RULES } from "../../public/core.js";

const enabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const baked = (id) => path.join(process.cwd(), "public", "data", "cascades", `${id}.json`);
const memory = new Map();

// Free storage allows few reads a month, so visits must not read it each time. One small manifest names the newest
// version of every map and is read at most once in 15 minutes per instance; a version file never changes, so it is
// read once and may come from the storage cache.
const TTL = 15 * 60_000;
const MANIFEST = "cascade/manifest.json";
let listing = { at: 0, value: null };
const maps = new Map();
const lists = new Map();

async function readBlob(name, { useCache = false } = {}) {
  const file = await get(name, { access: "private", useCache, abortSignal: AbortSignal.timeout(6000) });
  if (!file || file.statusCode !== 200) return null;
  return JSON.parse(await bounded(file.stream, 8_000_000));
}
async function writeBlob(name, value) {
  await put(name, JSON.stringify(value), {
    access: "private",
    contentType: "application/json",
    allowOverwrite: true,
    abortSignal: AbortSignal.timeout(12000),
  });
}

// Lookups that arrive together share one read. A failed read is not remembered.
function manifest({ fresh = false } = {}) {
  if (!fresh && listing.value && Date.now() - listing.at < TTL) return listing.value;
  const value = readBlob(MANIFEST).then((v) => v || { incidents: {} });
  listing = { at: Date.now(), value };
  value.catch(() => {
    if (listing.value === value) listing = { at: 0, value: null };
  });
  return value;
}
// Rewrites the manifest from a fresh read. An unreadable manifest is left as it is.
async function update(change) {
  const value = await manifest({ fresh: true }).catch(() => null);
  if (!value) return;
  change(value);
  await writeBlob(MANIFEST, value);
}
async function mapAt(id, v) {
  const key = `${id}@${v}`;
  if (!maps.has(key)) {
    const graph = await readBlob(`cascade/${id}/${v}.json`, { useCache: true });
    if (!graph) return null;
    maps.set(key, graph);
    if (maps.size > 40) maps.delete(maps.keys().next().value);
  }
  return maps.get(key);
}

export function snapshot(id) {
  if (!/^[a-z0-9-]{3,60}$/.test(id)) return null;
  const file = baked(id);
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
}

// A saved map is read under the present rules, with the links its organisation has published. Nothing is rewritten.
const current = (map) => settle(withCompanyLinks(map));

/** Latest stored cascade for an incident: Blob, then this instance's memory, then the baked snapshot. */
export async function latest(id) {
  if (enabled())
    try {
      const row = (await manifest()).incidents[id];
      const v = row ? await mapAt(id, row.version) : null;
      if (v) return { ...current(v), storage: "blob" };
    } catch {}
  if (memory.has(id)) return { ...current(memory.get(id)), storage: "memory" };
  const s = snapshot(id);
  return s ? { ...current(s), storage: "snapshot" } : null;
}

/** Version, time and size of the newest map, without reading the map itself. */
export async function summaryOf(id) {
  if (enabled())
    try {
      const row = (await manifest()).incidents[id];
      if (row) {
        // A row saved under older rules is counted again from its map.
        const map = row.stats?.rules === RULES ? null : await mapAt(id, row.version);
        return { ...row, ...(map ? { stats: current(map).stats } : {}), storage: "blob" };
      }
    } catch {}
  const g = memory.get(id) || snapshot(id);
  return g ? { version: g.version, generatedAt: g.generatedAt, stats: current(g).stats, storage: memory.has(id) ? "memory" : "snapshot" } : null;
}

/** The stored version list, newest first. A failed read throws: a list that cannot be read is not an empty one. */
export async function history(id) {
  if (enabled()) return (await readBlob(`cascade/${id}/history.json`)) || [];
  const s = snapshot(id);
  return s ? [{ version: s.version, at: s.generatedAt, stats: s.stats, transport: s.snapshot?.transport, change: null }] : [];
}

// The list as served to visitors: one storage read in 15 minutes per instance.
export async function sharedHistory(id) {
  if (!enabled()) return history(id);
  const hit = lists.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const value = await history(id);
  lists.set(id, { at: Date.now(), value });
  return value;
}

// The map a new run is compared with. Unlike latest(), a failed storage read is not covered by the older snapshot.
async function saved(id) {
  if (enabled()) {
    const name = `cascade/${id}/latest.json`;
    const v = await readBlob(name).catch(() => readBlob(name));
    if (v) return settle(v);
  }
  return settle(memory.get(id) || snapshot(id));
}

/**
 * Saves a new version and returns what changed since the previous one. Earlier versions stay readable.
 * A run that must not replace the saved map is not stored; `kept` then says why and carries the saved map.
 */
/** What one version added, as kept in the history and sent to webhook receivers. */
export const changeSummary = (change) => ({
  addedNodes: change.addedNodes?.length || 0,
  statusChanges: change.statusChanges || [],
  newFindings: (change.newFindings || []).slice(0, 12),
  first: !!change.first,
});

export async function save(graph) {
  let prev;
  try {
    prev = await saved(graph.incidentId);
  } catch {
    const map = snapshot(graph.incidentId);
    return { change: null, entry: null, previous: null, kept: { reason: "The saved map could not be read, so it was not replaced.", map: map && current(map) } };
  }
  const reason = keepReason(prev, graph);
  if (reason) {
    console.warn(`Saved map for ${graph.incidentId} kept: ${reason}`);
    // Sent as every visit reads it, with the published links, so it can be set beside what the run found.
    return { change: null, entry: null, previous: prev?.version || null, kept: { reason, map: prev && current(prev) } };
  }
  const change = diff(prev && prev.version !== graph.version ? prev : prev ? graph : null, graph);
  const entry = {
    version: graph.version,
    at: graph.generatedAt,
    stats: graph.stats,
    transport: summarise(graph.calls),
    change: changeSummary(change),
  };
  memory.set(graph.incidentId, graph);
  if (enabled()) {
    // Read once more before giving up. If it still fails, the version is stored but the list is not rewritten.
    const list = await history(graph.incidentId)
      .catch(() => history(graph.incidentId))
      .catch((e) => console.warn(`Version list for ${graph.incidentId} unreadable, left unchanged: ${e.message}`) || null);
    if (!list || list[0]?.version !== graph.version) await writeBlob(`cascade/${graph.incidentId}/${graph.version}.json`, graph);
    if (list && list[0]?.version !== graph.version) await writeBlob(`cascade/${graph.incidentId}/history.json`, [entry, ...list].slice(0, 200));
    await writeBlob(`cascade/${graph.incidentId}/latest.json`, graph);
    maps.set(`${graph.incidentId}@${graph.version}`, graph);
    await update((m) => (m.incidents[graph.incidentId] = { version: graph.version, generatedAt: graph.generatedAt, stats: graph.stats }));
    lists.delete(graph.incidentId);
  }
  return { change, entry, previous: prev?.version || null };
}

// When the daily job last gave each map its turn.
const TURNS = "cascade/turns.json";
export async function turns() {
  if (!enabled()) return memory.get("__turns") || {};
  return (await readBlob(TURNS)) || {};
}
// A list that cannot be read is not written over.
export async function saveTurn(id, at) {
  const value = { ...(await turns()), [id]: at };
  memory.set("__turns", value);
  if (enabled()) await writeBlob(TURNS, value);
}
/** The map that has waited longest first: never had a turn, then the oldest turn; the older map breaks a tie. */
export async function turnOrder(ids) {
  const last = await turns();
  const rows = await Promise.all(ids.map(async (id) => ({ id, turn: last[id] || "", made: (await summaryOf(id))?.generatedAt || "" })));
  return rows.sort((a, b) => a.turn.localeCompare(b.turn) || a.made.localeCompare(b.made)).map((r) => r.id);
}

export async function version(id, v) {
  if (enabled() && /^[a-f0-9]{12}$/.test(v))
    try {
      // Only a version on the list is read, so made-up version numbers cost no storage reads.
      if ((await sharedHistory(id)).some((e) => e.version === v)) return settle(await mapAt(id, v));
    } catch {}
  const s = snapshot(id);
  return s?.version === v ? settle(s) : null;
}

export function summarise(calls = []) {
  const by = {};
  for (const c of calls) by[c.transport] = (by[c.transport] || 0) + 1;
  return by;
}

function bakedCandidates() {
  const file = path.join(process.cwd(), "public", "data", "discovered.json");
  try {
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).candidates || [] : [];
  } catch {
    return [];
  }
}
export async function candidates() {
  if (!enabled()) return memory.get("__candidates") || bakedCandidates();
  try {
    return (await manifest()).candidates || bakedCandidates();
  } catch {
    return bakedCandidates();
  }
}
export async function saveCandidates(list) {
  memory.set("__candidates", list);
  if (enabled()) await update((m) => (m.candidates = list));
}
