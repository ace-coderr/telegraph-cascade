// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
import { createHash, createHmac } from "node:crypto";
import { get, put, head } from "@vercel/blob";
import { bounded, read } from "./io.js";
import { checkNotice, runCascadeInvestigation, getEpoch } from "../investigate.js";
import { INCIDENTS, CALIBRATION_LEDGER, cite } from "./records.js";
import { computeBrierMetrics } from "./cascade-data.js";
import { allowanceLeft } from "./telegraph.js";
import { COST } from "./budget.js";
import { settleShareForecasts, withShareForecasts } from "./forecasts.js";
import { AI_ERROR, plainError } from "../../public/core.js";

const filename = "cascade/stream-v1.json";
const blank = () => ({ events: [], lastRun: null, ledger: CALIBRATION_LEDGER });
const enabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const index = "https://www.woolworthsgroup.com.au/au/en/cyber-incident.html";
const digest = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

async function readHistory(writing = false) {
  if (!enabled()) return blank();
  const file = await get(filename, {
    access: "private",
    useCache: false,
    abortSignal: AbortSignal.timeout(6000),
  });
  if (!file) return blank();
  if (file.statusCode !== 200) throw Error("History unavailable");
  const value = JSON.parse(await bounded(file.stream, 6000000));
  if (!Array.isArray(value.events) || !Array.isArray(value.ledger)) throw Error("Invalid history");
  // Compressed responses carry weak validators. Only the matching strong
  // metadata ETag can guard a replacement if another job is finishing.
  if (!writing) return value;
  const { etag } = await head(filename, { abortSignal: AbortSignal.timeout(6000) });
  if (!etag || etag !== file.blob.etag.replace(/^W\//, "")) throw Error("History changed during read");
  return { ...value, etag };
}
export function discover(raw) {
  const links = new Map();
  for (const [, path, html] of raw.matchAll(
    /href="(\/au\/en\/our-newsroom\/media-releases\/latest-news\/20\d\d\/[\w-]{1,180}\.html)"[^>]*>([\s\S]{0,4000}?)<\/a>/gi,
  )) {
    const label = html.match(/<p class="cmp-teaser__content__title[^>]*>([^<]{1,260})</i)?.[1].trim() || "";
    const day = label.match(/^(\d\d?) ([A-Za-z]+)\b/);
    if (!day || !/(?:services|supply|distribution|cyber|online|delivery)/i.test(label)) continue;
    const timestamp = Date.parse(`${day[1]} ${day[2]} ${path.split("/").at(-2)} 00:00 GMT`);
    if (!Number.isFinite(timestamp) || timestamp > Date.now()) continue;
    const at = new Date(timestamp).toISOString().slice(0, 10);
    if (at <= "2026-12-20") continue;
    const url = new URL(path, index).href;
    links.set(url, { at, url, label, key: "notice-" + digest(url).slice(0, 12) });
  }
  return [...links.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
}
export function extendLedger(ledger, checks) {
  const updated = ledger.map((r) => ({ ...r }));
  for (const r of checks
    .filter((c) => c.evaluation?.match && c.evaluation.regions)
    .sort((a, b) => a.source.at.localeCompare(b.source.at))) {
    // Only the state breakdown forecasts; share price forecasts are settled separately.
    const open = updated.filter((x) => x.outcome === null && !x.kind);
    if (open.length !== 8 || r.source.at <= open[0].issuedAt) continue;
    for (const item of open) {
      const outcome = r.evaluation.regions[item.region];
      if (![0, 1].includes(outcome)) throw Error("Incomplete state bulletin");
      item.outcome = outcome;
      item.resolvedAt = r.source.at;
      item.source = r.source;
      updated.push({
        ...item,
        id: r.source.key + "-" + item.region,
        issuedAt: r.source.at,
        inputs: [...item.inputs, r.source],
        provider: "Cascade · regional frequency",
        probability: (item.probability * item.inputs.length + outcome) / (item.inputs.length + 1),
        baseline: outcome,
        outcome: null,
        resolvedAt: null,
        source: null,
      });
    }
  }
  return updated;
}
// Stored before failures were marked: both readers unavailable.
const unchecked = (e) => Boolean(e.failed) || Boolean(e.consensus?.providers?.length && e.consensus.providers.every((p) => p.status === "Source unavailable"));
export function mergeEvents(old, reports) {
  const next = [];
  for (const r of reports) {
    const id = r.incidentId + ":" + (r.source?.key || r.provenance.intent);
    const version = digest([id, r.evaluation.result, r.summary, r.followUp?.summary, r.evaluation.regions]);
    const previous = old.find((e) => e.id === id);
    if (previous?.version === version) continue;
    // A check that could not be made never replaces a reading that was.
    if (r.failed && previous && !unchecked(previous)) continue;
    next.push({ ...r, id, version, at: r.executedAt, previous: previous?.summary ?? null });
  }
  return next;
}
/** The exact body and headers of a notice-monitor delivery. The published sample is built here too. */
export function noticeDelivery(events, key) {
  const body = JSON.stringify({ event: "cascade.incident.material_delta", events });
  return { body, headers: { "Content-Type": "application/json", "X-Cascade-Signature-256": "sha256=" + createHmac("sha256", key).update(body).digest("hex") } };
}
export async function deliver(events, env = process.env, transport = fetch) {
  const { CASCADE_WEBHOOK_URL: url, CASCADE_WEBHOOK_SECRET: key } = env;
  if (!url || !key || !events.length) return "inactive";
  try {
    if (new URL(url).protocol !== "https:") return "invalid destination";
    const { body, headers } = noticeDelivery(events, key);
    const response = await transport(url, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      body,
      headers,
    });
    await response.body?.cancel();
    return response.ok ? "delivered" : "failed";
  } catch {
    return "failed";
  }
}
/** The publisher's list of notices. A dropped connection is tried once more; a refusal is left alone. The reason is
 *  kept, because Node calls every connection failure "fetch failed". */
export async function readIndex(fetchPage = read) {
  for (let go = 1; ; go++) {
    try {
      return { pages: discover(await fetchPage(index)), error: null };
    } catch (e) {
      if (go === 1 && e?.message === "fetch failed") continue;
      const why = [e?.message || e, e?.cause?.code || e?.cause?.message].filter(Boolean).join(": ");
      return { pages: null, error: `Page unreadable: the publisher refused or failed the direct read (${plainError(why).slice(0, 120)})` };
    }
  }
}
export async function monitor() {
  if (!enabled()) throw Error("Link private storage before scheduling.");
  const { etag, ...history } = await readHistory(true);
  const { pages, error: indexError } = await readIndex();
  const first = INCIDENTS[0];
  const extra = (pages || []).filter((p) => !first.sources.some((s) => s.url === p.url));
  // Each case takes up to four paid calls. When they do not all fit, the day decides where to start.
  const notices = [cite("w20"), ...extra];
  const room = Math.floor((allowanceLeft() + 1e-9) / COST.investigate);
  const start = Math.floor(Date.now() / 86_400_000) % INCIDENTS.length;
  const due = [...INCIDENTS.slice(start), ...INCIDENTS.slice(0, start)].slice(0, Math.max(0, room));
  const checks = await Promise.all(due.map(async (i) => (await runCascadeInvestigation({ incidentId: i.id, follow: true })).payload));
  const spare = Math.floor((allowanceLeft() + 1e-9) / 0.02);
  const reports = [...checks, ...(await Promise.all(notices.slice(0, Math.max(0, spare)).map((src) => checkNotice(first, src))))];
  const changes = mergeEvents(history.events, reports);
  const events = [...changes, ...history.events].sort((a, b) => b.at.localeCompare(a.at));
  const ledger = await settleShareForecasts(extendLedger(history.ledger, reports));
  const next = {
    events,
    ledger,
    lastRun: new Date().toISOString(),
    indexRead: pages !== null,
    ...(indexError ? { indexError } : {}),
    checked: reports.length,
  };
  const body = JSON.stringify(next);
  if (Buffer.byteLength(body) > 5500000) throw Error("Archive history before next update");
  await put(filename, body, {
    access: "private",
    contentType: "application/json",
    allowOverwrite: !!etag,
    ifMatch: etag,
    abortSignal: AbortSignal.timeout(12000),
  });
  shared = { at: 0, value: null };
  const unmade = reports.filter((r) => r.failed);
  if (unmade.length) console.warn(`${unmade.length} of ${reports.length} notice checks could not be made. First: ${unmade[0].failed}`);
  return {
    checked: reports.length,
    failed: unmade.length,
    changes: changes.length,
    matched: reports.filter((r) => r.evaluation.match).length,
    // A failed check is kept as a note of why, and is not sent out as a change in what was published.
    webhook: await deliver(changes.filter((c) => !c.failed)),
    lastRun: next.lastRun,
  };
}
// Readings stored by earlier runs may hold another service's raw error. It is made plain as they are read.
export function plainEvent(value) {
  if (Array.isArray(value)) return value.map(plainEvent);
  if (!value || typeof value !== "object") return value;
  const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, (k === "error" || k === "failed") && typeof v === "string" ? plainError(v) : plainEvent(v)]));
  // The summary of a check that could not be made repeats why.
  if (typeof value.failed === "string" && out.failed !== value.failed && typeof out.summary === "string") out.summary = out.summary.replace(value.failed, out.failed);
  if (typeof out.previous === "string" && AI_ERROR.test(out.previous)) out.previous = "An earlier check could not be made.";
  return out;
}
// Readers share one copy for 15 minutes, so page views do not use up the free plan's storage reads.
let shared = { at: 0, value: null };
async function readShared() {
  if (!enabled()) return blank();
  if (!shared.value || Date.now() - shared.at > 15 * 60_000) shared = { at: Date.now(), value: await readHistory() };
  return shared.value;
}
export async function feed(offset = 0, withEpoch = true) {
  const [data, epoch] = await Promise.all([readShared(), withEpoch ? getEpoch() : null]);
  const regional = data.events
    .filter((e) => e.evaluation?.regions && e.evaluation.match && e.source.at > "2026-12-20")
    .sort((a, b) => b.source.at.localeCompare(a.source.at));
  const events = plainEvent(data.events.slice(offset, offset + 40));
  // Forecasts recorded since the ledger was last stored are listed and counted with it.
  const ledger = withShareForecasts(data.ledger);
  return {
    epoch,
    lastRun: data.lastRun,
    checked: data.checked,
    indexRead: data.indexRead,
    indexError: data.indexError ? plainError(data.indexError) : null,
    regional,
    events,
    nextOffset: offset + events.length < data.events.length ? offset + events.length : null,
    calibration: { metrics: computeBrierMetrics(ledger), ledger },
  };
}
