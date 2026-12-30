// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
import { INCIDENTS, cite } from "./_lib/records.js";
import { ask as askTelegraph, withDeadline } from "./_lib/telegraph.js";
import { input, read, readJSON, send } from "./_lib/io.js";
import { SOURCES, UNAVAILABLE, available, describe } from "./_lib/sources.js";
import { COST, withBudget } from "./_lib/budget.js";
import { checkReport } from "./_lib/assurance.js";
import { plainError } from "../public/core.js";

const extraction = "CONTENT_EXTRACTION_GENERAL",
  stock = "STOCK_PRICE_ASX_EQUITY",
  uptime = "SERVER_UPTIME_MONITOR_GENERAL";
export const MINER_ROUTES = {
  [extraction]: [SOURCES.noticeReader, SOURCES.noticeSecondReader],
  [stock]: [SOURCES.shareQuote],
  [uptime]: [SOURCES.uptimeProbe, SOURCES.uptimePeer],
};
const node = "https://devnode.telegraphprotocol.com/api/";
const keys = { cart: "w23", parcel: "a8", civic: "h20", cloud: "y21", hammer: "b14", bank: "n18", quote: "v12" };
const followKeys = { cart: "w21", parcel: "a8", civic: "h23", cloud: "y14", hammer: "b23", bank: "n9", quote: "v19" };
const checks = {
  w23: ["daily store deliveries ramping up", "Daily store deliveries increasing"],
  w21: [
    "online services will not be restored until the new year",
    "Online services deferred until the new year",
  ],
  w20: ["in the act, stock availability varies", "ACT stock availability varies"],
  a8: ["no impact to australia post", "Postal operations unaffected"],
  a17: ["continued the interim injunction", "Interim injunction extended"],
  y21: ["ikea systems were not affected", "IKEA systems unaffected"],
  y14: ["is now contained", "Yotpo reported containment"],
  h20: ["taken some online forms and portals offline", "Selected forms and portals offline"],
  h23: ["alternative arrangements are available", "Alternative channels available"],
  b23: ["remediated the issue", "Remediation reported"],
  v12: ["this incident has not disrupted any of", "Bazaarvoice services not disrupted"],
  v19: ["no passwords, credit card details or other payment information were accessed", "ABC reports Officeworks said no payment details were accessed"],
};
const normalize = (s) =>
  String(s || "")
    .replace(/&#x27;|&#39;|&rsquo;|’/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;|\s+/gi, " ")
    .trim()
    .toLowerCase();
const plain = (s) =>
  normalize(
    s
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]{1,6000}>/g, " ")
      .replace(/&quot;|[“”]/g, '"'),
  );
export const getEpoch = async () => {
  try {
    const e = (await readJSON(node + "epoch", { signal: AbortSignal.timeout(4500) })).current_epoch;
    return Number.isInteger(e) ? e : null;
  } catch {
    return null;
  }
};
// Each request is a Telegraph direct miner request (see api/_lib/telegraph.js). Provenance reports the transport used.
async function ask(source, input) {
  if (!available(source)) return { data: null, unavailable: true, latencyMs: 0, spec: { ...describe(source), status: UNAVAILABLE } };
  const miner = {
    id: String(source.minerRegistrationId),
    slug: source.minerSlug,
    name: source.minerSlug,
    direct: source.endpointUrl,
    endpoint: source.endpoint,
    method: source.method,
    intent: source.intent,
  };
  const params = source.params(input);
  const r = await askTelegraph(miner, params, { question: input.question || input.url || "" });
  const p = r.provenance;
  const data = r.ok ? source.read(r.data) : null;
  // Why there is nothing to show: what stopped the call, or that the answer held nothing usable.
  const reason = data ? null : !r.ok ? p.error : source.intent === extraction ? "Page unreadable: the reader returned no text from it" : "The miner returned no usable answer";
  return {
    data,
    unavailable: !data,
    latencyMs: p.latencyMs,
    spec: {
      ...describe(source),
      ...(data ? {} : { status: UNAVAILABLE, error: reason }),
      activation: p.registration.activation,
      latencyMs: p.latencyMs,
      transport: p.transport,
      routedThroughTelegraph: p.routedThroughTelegraph,
      receipt: p.receipt,
      receiptUrl: p.receiptUrl,
      costUsd: p.costUsd,
      callId: p.id,
    },
  };
}
export function compareNotice(src, markup, data) {
  const publisher = plain(markup),
    title = normalize(markup.match(/<title[^>]*>([^<]+)/i)?.[1]);
  const same = Boolean(data?.url === src.url && title && title === normalize(data.title));
  const [phrase, label] = checks[src.key] || [];
  const text = normalize(data?.content);
  const supported = Boolean(same && phrase && text.includes(phrase) && publisher.includes(phrase));
  const matched = String(data?.content || "")
    .split("\n")
    .find((s) => phrase && normalize(s).includes(phrase));
  const proof = supported && matched && publisher.includes(normalize(matched));
  const snippet = proof ? phrase : null;
  // A title alone never verifies a service or the truth of the publisher's claim.
  const regions = {};
  if (same && new URL(src.url).hostname === "www.woolworthsgroup.com.au") {
    for (const line of String(data.content || "").split("\n")) {
      const text = normalize(line),
        state = text.match(/^in (?:the )?(wa|tas|act|nt|nsw|vic|sa|qld), /)?.[1];
      if (!state || !publisher.includes(text) || text.length > 650) continue;
      if (/with (known )?gaps in /.test(text)) regions[state.toUpperCase()] = 1;
      else if (text.includes("maintain availability")) regions[state.toUpperCase()] = 0;
    }
  }
  const breakdown = Object.keys(regions).length === 8 ? regions : null;
  const verified = Boolean(proof || breakdown);
  return {
    match: verified,
    regions: breakdown,
    result: verified ? "Source text matched" : same ? "Title only" : "Unverified",
    note: verified
      ? "The miner returned the same URL, title and statement as a separate read of the publisher. This confirms what was published."
      : same
        ? "The title matches. The operational statement still needs review."
        : "The source and the response could not be matched.",
    finding: breakdown
      ? `Reported grocery gaps: ${
          Object.keys(regions)
            .filter((k) => regions[k])
            .join(", ") || "none"
        }`
      : proof
        ? label
        : null,
    snippet,
  };
}
export async function checkNotice(inc, src) {
  const question = `What did ${src.label} report on ${src.at}?`;
  const params = { url: src.url, question };
  let pageError = null;
  const [primary, second, raw, epoch] = await Promise.all([
    ask(SOURCES.noticeReader, params),
    ask(SOURCES.noticeSecondReader, params),
    read(src.url).catch((e) => {
      pageError = plainError(e?.message || e).slice(0, 120);
      return "";
    }),
    getEpoch(),
  ]);
  const providers = [primary, second];
  const evaluated = providers.map((p) => compareNotice(src, raw, p.data));
  const best = evaluated.findIndex((v) => v.match),
    idx =
      best >= 0
        ? best
        : Math.max(
            0,
            evaluated.findIndex((v) => v.result === "Title only"),
          );
  const evaluation = evaluated[idx];
  const chosen = providers[idx];
  const consensus = {
    providersQueried: 2,
    providers: providers.map((p, i) => ({ ...p.spec, result: evaluated[i].result })),
  };
  const unread = providers.every((p) => p.unavailable);
  // A check that could not be made is not a reading: no reader answered, or there was nothing to compare theirs with.
  const failed = unread
    ? [...new Set(providers.map((p) => p.spec.error).filter(Boolean))].join("; ") || "No reader answered"
    : pageError
      ? `Page unreadable: the publisher refused or failed the direct read (${pageError})`
      : null;
  const summary = failed
    ? `${src.label}: not checked. ${failed}. Open the notice to read it.`
    : evaluation.finding || `${src.label}: ${evaluation.result.toLowerCase()}. Review the notice.`;
  const next = [];
  if (inc.asxTicker && evaluation.match)
    next.push({
      intent: stock,
      question: `What is the current share price of ${inc.asxTicker} on the ASX in Australian dollars?`,
      reason: `Check market context after ${summary}`,
    });
  const nextKey = followKeys[inc.icon];
  if (nextKey !== src.key)
    next.push({
      intent: extraction,
      sourceKey: nextKey,
      question: `What does ${cite(nextKey).label} say about ${inc.title.toLowerCase()}?`,
    });
  if (src.key === "a8" && evaluation.match)
    next.push({
      intent: extraction,
      sourceKey: "a17",
      question: "Has the same notice been updated since the interim order?",
    });
  return {
    ok: !!chosen.data,
    ...(failed ? { failed } : {}),
    incidentId: inc.id,
    executedAt: new Date().toISOString(),
    question,
    summary,
    source: src,
    evaluation,
    consensus,
    answer: {
      url: chosen.data?.url,
      title: String(chosen.data?.title || "").slice(0, 240),
      matchedText: evaluation.snippet,
      method: chosen.data?.method,
      asOf: chosen.data?.as_of,
    },
    provenance: { ...chosen.spec, intent: extraction, telegraphEpoch: epoch },
    autonomousFollowUpQuestions: next,
  };
}
async function quote(inc, ticker) {
  const question = `What is the current share price of ${ticker} on the ASX in Australian dollars?`;
  if (!available(SOURCES.shareQuote))
    return unavailable(inc, question, `${ticker} price`, SOURCES.shareQuote, stock);
  const source = `https://asx.api.markitdigital.com/asx-research/1.0/companies/${ticker}/header`;
  const [result, reference, epoch] = await Promise.all([
    ask(SOURCES.shareQuote, { question, ticker }),
    readJSON(source).catch(() => null),
    getEpoch(),
  ]);
  const a = result.data,
    ref = reference?.data;
  const valid = a?.ticker === ticker && a.currency === "AUD" && Number.isFinite(a.price_aud) && a.price_aud > 0;
  const agrees = !!(valid && ref?.symbol === ticker && Math.abs(ref.priceLast - a.price_aud) < 0.0001);
  // A miner that reads the reference feed cannot be verified by it.
  const independent = !SOURCES.shareQuote.readsReference;
  const evaluation = {
    match: agrees && independent,
    result: !agrees ? "Unverified" : independent ? "Price matched" : "Same as ASX's quote, not a second source",
    reference: ref?.priceLast ?? null,
    source,
    note: independent
      ? "Separate ASX read. Price changes do not show cause."
      : "This miner's median includes ASX's own feed, so agreeing with ASX shows the price was read correctly. It is not an independent check. Price changes do not show cause.",
  };
  const follow =
    valid && inc.peer && ticker !== inc.peer
      ? [
          {
            intent: stock,
            question: `What is the current share price of ${inc.peer} on the ASX in Australian dollars?`,
            reason: `Compare ${ticker} at $${a.price_aud} with a sector peer.`,
          },
        ]
      : [];
  return {
    ok: valid,
    incidentId: inc.id,
    executedAt: new Date().toISOString(),
    question,
    answer: a,
    evaluation,
    consensus: { providersQueried: 1 },
    summary: valid ? `${ticker} $${a.price_aud.toFixed(2)} AUD · ${evaluation.result}` : "Price unavailable",
    provenance: { ...result.spec, intent: stock, telegraphEpoch: epoch },
    autonomousFollowUpQuestions: follow,
  };
}
// No value, old or new, stands in for a source that cannot be asked.
function unavailable(inc, question, what, source, intent) {
  return {
    ok: false,
    unavailable: true,
    incidentId: inc.id,
    executedAt: new Date().toISOString(),
    question,
    answer: null,
    summary: `${what}: source unavailable`,
    evaluation: { match: false, result: UNAVAILABLE, note: "No miner is connected for this check." },
    consensus: { providersQueried: 0 },
    provenance: { ...describe(source), intent },
    autonomousFollowUpQuestions: [],
  };
}
// Compatibility check limited to the existing public service-status example.
const SITE = "immi.homeaffairs.gov.au";
async function serviceStatus(inc) {
  const question = `Is https://${SITE} answering right now?`;
  if (!available(SOURCES.uptimeProbe))
    return unavailable(inc, question, "Service status", SOURCES.uptimeProbe, uptime);
  const [one, two, epoch] = await Promise.all([
    ask(SOURCES.uptimeProbe, { host: SITE }),
    ask(SOURCES.uptimePeer, { host: SITE }),
    getEpoch(),
  ]);
  const read = [one, two].filter((c) => c.data);
  const first = read[0] ?? one;
  const both = read.length === 2;
  const match = both && Number.isInteger(one.data.http_status) && one.data.http_status === two.data.http_status;
  const agree = both && one.data.state === two.data.state;
  const result = !read.length
    ? UNAVAILABLE
    : !both
      ? "One check only"
      : agree
        ? "Two checks agree"
        : "The two checks differ";
  const seen = !read.length
    ? "source unavailable"
    : !both
      ? `${first.data.state} (one check, the other did not answer)`
      : agree
        ? one.data.state
        : `${one.data.state} by one check, ${two.data.state} by the other`;
  return {
    ok: !!read.length,
    incidentId: inc.id,
    question,
    executedAt: new Date().toISOString(),
    answer: first.data,
    summary: `Public website ${SITE}: ${seen}`,
    evaluation: {
      match,
      result,
      note: "Each check looks from one place. Restricted means the site refused the probe, not that it is down. An answering home page does not show that forms work.",
    },
    provenance: { ...first.spec, telegraphEpoch: epoch, intent: uptime },
    consensus: { providersQueried: 2, providersAnswered: read.length, peer: two.spec, peerStatus: two.data?.http_status ?? null },
    autonomousFollowUpQuestions: ["h20", "h23"].map((sourceKey) => ({
      intent: extraction,
      sourceKey,
      question: `What did ${cite(sourceKey).label} report?`,
    })),
  };
}
export async function runCascadeInvestigation({
  incidentId = INCIDENTS[0].id,
  intent = extraction,
  question = "",
  sourceKey,
  follow = false,
} = {}) {
  const inc = INCIDENTS.find((i) => i.id === incidentId);
  const bad = {
    statusCode: 400,
    payload: { ok: false, error: "Choose a supported incident, source or ticker." },
  };
  if (!inc || typeof question !== "string" || question.length > 1200) return bad;
  let payload;
  if (intent === stock) {
    const ticker = [inc.asxTicker, inc.peer].find(
      (t) => t && new RegExp(`\\b${t}\\b`, "i").test(question || inc.asxTicker),
    );
    if (!ticker) return bad;
    payload = await quote(inc, ticker);
    if (follow === true && payload.ok && ticker === inc.asxTicker && inc.peer)
      payload.followUp = await quote(inc, inc.peer);
  } else if (intent === uptime && inc.icon === "civic") payload = await serviceStatus(inc);
  else if (intent === extraction) {
    const src = inc.sources.find((s) => s.key === (sourceKey || keys[inc.icon]));
    if (!src || src.url.endsWith(".pdf")) return bad;
    payload = await checkNotice(inc, src);
    if (follow === true && payload.ok) {
      const hop = payload.autonomousFollowUpQuestions[0];
      if (hop?.intent === stock) payload.followUp = await quote(inc, inc.asxTicker);
      else if (hop?.sourceKey && !cite(hop.sourceKey).url.endsWith(".pdf"))
        payload.followUp = await checkNotice(inc, cite(hop.sourceKey));
    }
  } else return bad;
  return { statusCode: payload.ok ? 200 : payload.unavailable ? 503 : 502, payload };
}
export const config = { maxDuration: 45 };
async function handle(req, res) {
  try {
    const args =
      req.method === "POST"
        ? await input(req)
        : Object.fromEntries(new URL(req.url, "https://cascade.local").searchParams);
    if (args.action === "check-report") {
      if (req.method !== "POST" || !/^application\/json(?:\s*;|$)/i.test(req.headers?.["content-type"] || "")) return send(res, { ok: false, error: "Use a JSON POST." }, 405);
      const result = await checkReport(args);
      return send(res, result.body, result.code);
    }
    const done = await withBudget(COST.investigate, () => runCascadeInvestigation(args));
    if (!done.ran) return send(res, { ok: false, limited: done.message, error: done.message }, 429);
    send(res, done.value.payload, done.value.statusCode);
  } catch {
    send(res, { ok: false, error: "Invalid investigation request." }, 400);
  }
}
export default (req, res) => withDeadline(38_000, () => handle(req, res));
