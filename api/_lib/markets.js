// SPDX-License-Identifier: Apache-2.0
// Investor reaction around a disclosure, measured against the S&P/ASX 200.
// Asked of Truvian miner 7052 /reaction first (closes from CNBC and Yahoo Finance). Yahoo Finance alone is the
// labelled fallback, used only when the miner gives no usable answer.
import { bounded } from "./io.js";
import { plainError } from "../../public/core.js";

// Every trading day from 1 to 60 after the event: the miner returns only the sessions that have happened.
export const WINDOWS = Array.from({ length: 60 }, (_, i) => i + 1).join(",");
const CAUSE = "A price move shows correlation, not cause.";

const cache = new Map();
async function closes(symbol, from) {
  const key = symbol + from;
  if (cache.has(key) && Date.now() - cache.get(key).at < 1800_000) return cache.get(key).value;
  const p1 = Math.floor(Date.parse(from + "T00:00:00Z") / 1000) - 21 * 86400;
  const p2 = Math.floor(Date.now() / 1000);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${p2}&interval=1d`;
  const r = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { "user-agent": "Mozilla/5.0 TelegraphCascade", accept: "application/json" },
  });
  if (!r.ok) throw Error(`HTTP ${r.status}`);
  const d = JSON.parse(await bounded(r.body, 400_000))?.chart?.result?.[0];
  const ts = d?.timestamp || [];
  const c = d?.indicators?.quote?.[0]?.close || [];
  // Yahoo stamps ASX sessions at the open, 10:00 Sydney time (UTC+11 in summer), so the UTC date is the session day.
  const rows = ts
    .map((t, i) => ({ date: new Date((t + 11 * 3600) * 1000).toISOString().slice(0, 10), close: c[i] }))
    .filter((x) => Number.isFinite(x.close));
  const value = { rows, url: url.replace(/period1=\d+&period2=\d+/, "range=custom") };
  cache.set(key, { at: Date.now(), value });
  return value;
}

const pct = (a, b) => Number(((a / b - 1) * 100).toFixed(2));

/**
 * Reads the miner's answer. A close that only one history holds has not been checked against a second, and the
 * result says so: one source is never counted as two.
 */
export function readReaction(d, code, eventDate, asOf = null) {
  const keep = (x) => x && Number.isFinite(x.close) && (!asOf || x.date <= asOf);
  const rows = Array.isArray(d?.windows) ? d.windows.filter(keep) : [];
  const idx = new Map((d?.index_closes || []).filter(keep).map((x) => [x.date, x]));
  const latest = rows.at(-1);
  if (!latest || !keep(d.base) || !keep(d.index_base) || !idx.has(latest.date)) return { ok: false, error: "Not enough trading days" };
  // The stock's own histories, which the miner lists beside the index's.
  const sources = (d.sources || [])
    .filter((x) => /^https:\/\//.test(x?.url) && x.name && !x.name.includes("S&P/ASX 200"))
    .map((x) => ({ url: x.url, publisher: String(x.name).slice(0, 80) }));
  if (!sources.length) return { ok: false, error: "The answer named no source" };
  const names = sources.map((x) => x.publisher.replace(/ daily history.*$/, ""));
  // Closes after the base carry no flag of their own; the miner's answer text says when one history held them.
  const checked =
    names.length > 1 &&
    !/one history only/.test(d.answer || "") &&
    [d.base, d.event_day, d.index_base, ...rows.map((x) => idx.get(x.date))].every((x) => !x || x.agreement === "agree");
  const capped = latest.trading_days_after >= 60;
  const note = [
    checked
      ? `Closes from ${names.join(" and ")}, which agree within 0.5%.`
      : names.length > 1
        ? `Closes from ${names.join(" and ")}, but some dates are held by one of them only, so those are not checked against a second source.`
        : `Closes from ${names[0]} only: one source, not checked against a second.`,
    capped ? "The figures stop at the 60th trading day after the notice." : null,
    rows.some((x) => x.traded === false) ? "No shares traded on some of these days (a trading halt or a quiet day), which shows as no move." : null,
  ]
    .filter(Boolean)
    .join(" ");
  const stockPct = pct(latest.close, d.base.close);
  const marketPct = pct(idx.get(latest.date).close, d.index_base.close);
  const price = (x) => [x.date, Number(x.close.toFixed(3))];
  return {
    ok: true,
    code,
    eventDate,
    base: { date: d.base.date, close: d.base.close },
    firstSession: { date: rows[0].date, close: rows[0].close, changePct: pct(rows[0].close, d.base.close) },
    latest: { date: latest.date, close: latest.close },
    stockPct,
    marketPct,
    abnormalPct: Number((stockPct - marketPct).toFixed(2)),
    sessions: rows.length,
    series: [d.base, ...rows].map(price),
    indexSeries: [d.index_base, ...rows.map((x) => idx.get(x.date)).filter(Boolean)].map(price),
    checked,
    capped,
    sources,
    method: `Close on the last session before the first notice to the ${capped ? "60th session after it" : "latest close"}, minus the S&P/ASX 200 change over the same sessions, read by Truvian miner 7052. ${note} ${CAUSE}`,
  };
}

/** Public daily closes alone. `reason` says why they stand in for the miner, when they do. */
async function publicStudy(code, eventDate, asOf, reason) {
  const started = Date.now();
  const source = {
    capability: "ASX price history",
    transport: "public-data",
    routedThroughTelegraph: false,
    provider: reason ? "Yahoo Finance daily closes (fallback: no usable answer from miner 7052)" : "Yahoo Finance daily closes",
    ...(reason ? { fallbackReason: reason } : {}),
  };
  try {
    const [stock, index] = await Promise.all([closes(`${code}.AX`, eventDate), closes("^AXJO", eventDate)]);
    const cut = (rows) => rows.filter((r) => !asOf || r.date <= asOf);
    const s = cut(stock.rows),
      m = cut(index.rows);
    const before = s.filter((r) => r.date < eventDate).at(-1);
    const after = s.filter((r) => r.date >= eventDate);
    const mBefore = m.filter((r) => r.date <= (before?.date || "")).at(-1);
    const latest = after.at(-1),
      first = after[0];
    const mLatest = m.filter((r) => r.date <= (latest?.date || "")).at(-1);
    if (!before || !latest || !mBefore || !mLatest) throw Error("Not enough trading days");
    const stockPct = pct(latest.close, before.close);
    const marketPct = pct(mLatest.close, mBefore.close);
    return {
      ok: true,
      code,
      eventDate,
      base: before,
      firstSession: first ? { ...first, changePct: pct(first.close, before.close) } : null,
      latest,
      stockPct,
      marketPct,
      abnormalPct: Number((stockPct - marketPct).toFixed(2)),
      sessions: after.length,
      series: s.filter((r) => r.date >= before.date).map((r) => [r.date, Number(r.close.toFixed(3))]),
      indexSeries: m.filter((r) => r.date >= mBefore.date).map((r) => [r.date, Number(r.close.toFixed(2))]),
      checked: false,
      sources: [{ url: stock.url, publisher: "Yahoo Finance daily closes" }],
      method: `Close on the last session before the first notice to the latest close, minus the S&P/ASX 200 change over the same sessions. From Yahoo Finance alone${reason ? ", used because miner 7052 gave no usable answer" : ""}: one source, not checked against a second. ${CAUSE}`,
      provenance: { ...source, url: stock.url, latencyMs: Date.now() - started, startedAt: new Date(started).toISOString() },
    };
  } catch (e) {
    return { ok: false, code, eventDate, error: plainError(e.message || e), provenance: { ...source, latencyMs: Date.now() - started } };
  }
}

/**
 * Price change from the last close before `eventDate` to the latest close, less the index change. `askMiner` sends
 * the request the caller's way, so it stays inside the run's call limit, deadline, spending and record of calls.
 */
export async function eventStudy(code, eventDate, { asOf = null, askMiner = null } = {}) {
  let reason = null;
  if (askMiner) {
    const r = await askMiner({ ticker: code, date: eventDate, windows: WINDOWS });
    if (r.ok) {
      const study = readReaction(r.data, code, eventDate, asOf);
      if (study.ok) return { ...study, provenance: r.provenance };
      reason = study.error;
    } else reason = r.provenance?.error || "The call failed";
  }
  return publicStudy(code, eventDate, asOf, reason);
}
