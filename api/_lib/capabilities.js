// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Specialist intelligence used by Cascade. Each capability is a Telegraph miner built by another builder (or by us),
// asked through api/_lib/telegraph.js. Normalisers turn each miner's documented output into Cascade facts:
// nodes, links and evidence. Nothing here invents a relationship, an amount or a date: every fact carries the
// miner's quote, URL and publication date, and anything a miner reports as unknown stays unknown.

import { hasName } from "./entities.js";
import { spendingAmount } from "../../public/core.js";

export const MINERS = {
  occurrence: { id: '6309', slug: 'fourcast-sports-intelligence', name: 'Fourcast', builder: 'thisyearnofear', docs: 'https://github.com/thisyearnofear/fourcast', intent: 'EVENT_OUTCOME_RESOLUTION_GENERAL', endpoint: '/event-outcome', method: 'GET', role: 'Look for a published passage about a reported effect. No match is not a denial.' },
  quality: { id: '6898', slug: 'cognivern-task-quality', name: 'Cognivern', builder: 'thisyearnofear', docs: 'https://github.com/thisyearnofear/cognivern', intent: 'TASK_EXECUTION_QUALITY_GENERAL', endpoint: '/api/telegraph-miner/task-execution-quality', method: 'GET', role: 'Check the wording of an impact summary, not the truth of the incident.' },
  dependencies: {
    id: "7039",
    slug: "osuwon-footing",
    name: "Osuwon Footing",
    builder: "ace-coderr",
    docs: "https://github.com/ace-coderr/osuwon",
    intent: "DNS_RECORD_LOOKUP_GENERAL",
    endpoint: "/footing",
    method: "GET",
    direct: "https://osuwon-footing.ace-won.workers.dev/footing",
    role: "Documented supplier and customer links, shared infrastructure in public DNS, labelled outage simulation and replay records",
    ttl: 3600,
  },
  spending: {
    id: "7083",
    slug: "spillway",
    name: "Spillway Research Synthesis",
    builder: "Spillway",
    docs: null,
    intent: "RESEARCH_SYNTHESIS_GENERAL",
    endpoint: "/research",
    method: "GET",
    direct: "https://telegraph-hub.belgiumcentral.cloudapp.azure.com/spillway/research",
    role: "Where customer spending moved after an incident, from checked records",
    ttl: 3600,
  },
  disclosures: {
    id: "7054",
    slug: "asx-announcements",
    name: "ASX Company Announcements",
    builder: "AdversarialEval (Ritapossible)",
    docs: "https://github.com/Ritapossible/AdversarialEval",
    intent: "REGULATORY_FILING_MONITOR_GENERAL",
    endpoint: "/announcements",
    method: "POST",
    direct: "https://adversarialeval.vercel.app/p/asx-announcements/announcements",
    role: "ASX continuous disclosure for an issuer and period",
    ttl: 1800,
  },
  extraction: {
    id: "5230",
    slug: "zk-docgraph",
    name: "ZK DocGraph",
    builder: "zkasuran",
    docs: null,
    // The source page returned 404 on 27 December 2026, so it is named and not linked.
    docsOffline: "github.com/zkasuran/telegraph-catalog-miners",
    intent: "CONTENT_EXTRACTION_GENERAL",
    endpoint: "/extract",
    method: "POST",
    direct: "https://telegraph-s2-docgraph.margyn.workers.dev/extract",
    role: "Text of a public document (PDF text layer or HTML) with retrieval time",
    ttl: 86400,
  },
  price: {
    id: "7052",
    slug: "truvian-asx-price",
    name: "Truvian ASX Share Price",
    builder: "Truvian (mrnetwork0001)",
    docs: "https://github.com/mrnetwork0001/Truvian",
    intent: "STOCK_PRICE_ASX_EQUITY",
    endpoint: "/price",
    method: "GET",
    direct: "https://truth.truvian.xyz/intel/asx/price",
    role: "Median ASX price from four market data services",
    ttl: 600,
  },
  reaction: {
    id: "7052",
    slug: "truvian-asx-price",
    name: "Truvian ASX Share-Price Reaction",
    builder: "Truvian (mrnetwork0001)",
    docs: "https://github.com/mrnetwork0001/Truvian/blob/main/docs/cascade/asx-prices.md",
    intent: "STOCK_PRICE_ASX_EQUITY",
    endpoint: "/reaction",
    method: "GET",
    direct: "https://truth.truvian.xyz/intel/asx/reaction",
    role: "Daily closes after a dated event against the S&P/ASX 200, from two price histories that must agree",
    ttl: 1800,
  },
  fundamentals: {
    id: "7055",
    slug: "asx-company-facts",
    name: "ASX Company Facts",
    builder: "AdversarialEval (Ritapossible)",
    docs: "https://github.com/Ritapossible/AdversarialEval",
    intent: "FINANCIAL_DATA_GENERAL",
    endpoint: "/facts",
    method: "POST",
    direct: "https://adversarialeval.vercel.app/p/asx-company-facts/facts",
    role: "Annual revenue a listed company reported, from the ASX's key statistics, for the last financial year before a date",
    ttl: 86400,
  },
  headlines: {
    id: "7065",
    slug: "truvian-news-headlines",
    name: "Truvian News Headlines",
    builder: "Truvian (mrnetwork0001)",
    docs: "https://github.com/mrnetwork0001/Truvian",
    intent: "NEWS_HEADLINES_GENERAL",
    endpoint: "/list",
    method: "GET",
    direct: "https://truth.truvian.xyz/intel/headlines/list",
    role: "Current headlines for an Australian topic with publisher and time",
    ttl: 900,
  },
  news: {
    id: "6762",
    slug: "countersign-intel",
    name: "Countersign Incident News Search",
    builder: "Countersign (ANThonyRix)",
    docs: "https://github.com/ANThonyRix/countersign-miners",
    intent: "NEWS_HEADLINES_GENERAL",
    endpoint: "/search",
    method: "GET",
    direct: "https://countersign.ink/api/miners/countersign-intel/search",
    role: "Dated article search with an as_of cutoff for replay",
    ttl: 900,
  },
  obligations: {
    id: "7040",
    slug: "sensei-disruption-cost",
    name: "Sensei Disruption Cost Calculator",
    builder: "defisensei-maxxing",
    docs: "https://github.com/defisensei-maxxing/telegraph-contract-triggers",
    intent: "CONTRACT_OBLIGATION_AUDIT_GENERAL",
    endpoint: "/disruption-cost",
    method: "POST",
    direct: "https://34-153-169-35.sslip.io/disruption-cost",
    role: "Regulator reports and contract consequences by disruption length",
    ttl: 86400,
  },
  contracts: {
    id: "7116",
    slug: "moneyowed-supplier-links",
    name: "MONEY OWED Supplier Links",
    builder: "MONEY OWED",
    docs: "https://moneyowed.38-49-216-59.sslip.io/miner-links.yaml",
    intent: "PURCHASE_ORDER_VERIFY_GENERAL",
    endpoint: "/supplier-links",
    method: "GET",
    direct: "https://moneyowed.38-49-216-59.sslip.io/supplier-links",
    role: "AusTender federal contracts and published customer or berth-tenant lists",
    ttl: 3600,
  },
  port: {
    id: "6596",
    slug: "countersign-maritime",
    name: "Countersign Maritime & Delay Risk",
    builder: "Countersign (ANThonyRix)",
    docs: "https://github.com/ANThonyRix/countersign-miners#countersign-maritime",
    intent: "LIVE_PORT_CONGESTION_GENERAL",
    endpoint: "/port",
    method: "GET",
    direct: "https://countersign.ink/api/miners/countersign-maritime/port",
    role: "Australian port congestion, sea-state wait estimates, stevedores and exposed industries",
    ttl: 600,
  },
  enrichment: {
    id: "6763",
    slug: "countersign-enrich",
    name: "Countersign B2B Infrastructure Enricher",
    builder: "Countersign (ANThonyRix)",
    docs: "https://github.com/ANThonyRix/countersign-miners#countersign-enrich",
    intent: "B2B_IDENTITY_ENRICHMENT_GENERAL",
    endpoint: "/enrich",
    method: "GET",
    direct: "https://countersign.ink/api/miners/countersign-enrich/enrich",
    role: "Observed SaaS, CDN, cloud and email providers for a domain from public DNS and HTTP headers",
    ttl: 3600,
  },
  dnsCheck: {
    id: "6769",
    slug: "skyclaim-dns-ip-v1",
    name: "SkyClaim DNS Lookup",
    builder: "kellycryptos (SkyClaim)",
    docs: "https://github.com/kellycryptos/SkyClaim",
    intent: "DNS_RECORD_LOOKUP_GENERAL",
    endpoint: "/dns",
    method: "GET",
    direct: "https://skyclaimpro.vercel.app/api/miner/dns",
    role: "Independent DNS-over-HTTPS record lookup (NS, MX, TXT, A) to cross-check Osuwon Footing (#7039) provider records",
    ttl: 3600,
  },
  // Two general models from different builders, asked the same thing so that their answers can be compared. What they
  // say is general knowledge without a source: it is shown as unchecked and never becomes a fact on an incident map.
  opinion: {
    id: "7409",
    slug: "bc-s2p2-micro-02",
    name: "Telegraph S2P2 Chat & Language Generation Micro-Router",
    builder: "boowenchen",
    docs: "https://github.com/boowenchen/telegraph-s2p2",
    intent: "CHAT_COMPLETION_GENERAL",
    endpoint: "/omni/eval/chat-completion",
    method: "GET",
    direct: "https://telegraph-s2p2-miners.sidecoo-b20-guard-worker.workers.dev/omni/eval/chat-completion",
    role: "What a person or business in a described situation relies on, and who relies on them",
    ttl: 3600,
  },
  secondOpinion: {
    id: "6861",
    slug: "asuraproof-chat-engine",
    name: "AsuraProof Chat Engine",
    builder: "zkasuran",
    docs: "https://github.com/zkasuran/telegraph-s2-part2",
    intent: "CHAT_COMPLETION_GENERAL",
    endpoint: "/chat-engine",
    method: "GET",
    direct: "https://asuraproof.vercel.app/chat-engine",
    role: "A second, separate answer to the same question, to show where the two agree and differ",
    ttl: 3600,
  },
  // Asked once, and only when one of the two above gave nothing that could be read. Its answer stands in for that
  // one, so the visitor still has two answers to compare.
  spareOpinion: {
    id: "6133",
    slug: "zkasuran-s2-chat",
    name: "General assistant replies",
    builder: "zkasuran",
    docs: null,
    intent: "CHAT_COMPLETION_GENERAL",
    endpoint: "/chat",
    method: "GET",
    direct: "https://telegraph-answers.vercel.app/chat",
    role: "A stand-in answer when one of the two above gave nothing that could be read",
    ttl: 3600,
  },
  // Not registered on Telegraph yet, so it has no miner id and is asked at its public endpoint, labelled as such.
  // When it is registered, set id, slug and intent here and remove `registered`; nothing else changes.
  grid: {
    id: null,
    registered: false,
    slug: "aemo-grid-events",
    name: "Australian Grid Supply Events",
    builder: "Chrysolite (investor567768)",
    docs: "https://github.com/investor567768/telegraph-provider/blob/main/docs/cascade-grid.md",
    intent: null,
    endpoint: "/aemo-events",
    method: "GET",
    direct: "https://telegraph-provider.vercel.app/api/aemo-events",
    role: "Loss of supply that AEMO reported in a grid region and day, with its notices",
    ttl: 300,
  },
  gridPrice: {
    id: "6895",
    slug: "chrysolite-aemo-nem-price",
    name: "Australian Grid Power Price",
    builder: "Chrysolite (investor567768)",
    docs: "https://github.com/investor567768/telegraph-provider/blob/main/docs/cascade-grid.md",
    intent: "GRID_POWER_PRICE_GENERAL",
    endpoint: "/aemo-price",
    method: "GET",
    direct: "https://telegraph-provider.vercel.app/api/power-price",
    role: "AEMO's wholesale electricity price for a grid region",
    ttl: 300,
  },
  // A forecast from the moment it is asked, so it never belongs in Replay or in a saved map.
  storm: {
    id: "7066",
    slug: "chrysolite-storm-fire-grid",
    name: "Storm, Fire and Grid",
    builder: "Chrysolite (investor567768)",
    docs: "https://github.com/investor567768/telegraph-provider/blob/main/docs/cascade-grid.md",
    intent: "STORM_ALERT_GENERAL",
    endpoint: "/storm-grid",
    method: "GET",
    direct: "https://telegraph-provider.vercel.app/api/storm-alert",
    role: "Storm risk forecast for a place over the hours ahead",
    ttl: 1800,
  },
  // A second, independent forecast shown beside the first in What to watch. Not an official warning.
  stormSecond: {
    id: "7692",
    slug: "storm-rider",
    name: "Storm Rider",
    builder: "Namite Studios (jadonamite)",
    docs: "https://github.com/jadonamite/storm-rider",
    intent: "STORM_ALERT_GENERAL",
    endpoint: "/v1/storm/alert",
    method: "GET",
    direct: "https://stormrider.namite.xyz/v1/storm/alert",
    role: "Second storm risk forecast, read from NOAA GFS",
    ttl: 1800,
  },
};

// Capabilities we need and could not find on the network yet. Shown in the product and in the builder request.
export const GAPS = [
  {
    capability: "Live anchorage queue counts and cold-chain freight volumes for Australian ports",
    intent: "LIVE_PORT_CONGESTION_GENERAL or SHIPMENT_DELAY_RISK_GENERAL with Australian AIS anchorage telemetry",
    why: "Port conditions (#6596) and Port of Melbourne SEMP berth tenants (#7116) supply coastal congestion, stevedores and tenant links; live non-Baltic AIS anchorage counts and truck capacity remain open.",
    interim: "Detonate combines #6596 marine wait estimates with #7116 SEMP 2024 berth tenants and states the non-Baltic anchorage caveat.",
  },
  {
    capability: "Product co-purchase and category substitution (basket) data",
    intent: "RESEARCH_QUERY_GENERAL speciality or a new RETAIL_BASKET_SHIFT intent",
    why: "The strawberry question: which products and shops lose or gain when a category is short.",
    interim: "Shown as an open question on the cascade.",
  },
  {
    capability: "Supplier and customer links beyond the 40 held by Osuwon",
    intent: "B2B_IDENTITY_ENRICHMENT_GENERAL with disclosed counterparties (annual reports, AusTender)",
    why: "Depth stops where no documented link exists. More links means a longer, verified chain.",
    interim: "Frontier nodes say no further links are documented.",
  },
];

const norm = (s) =>
  String(s || "")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
export const keyOf = (name) =>
  "org:" +
  norm(name)
    .toLowerCase()
    .replace(/\b(limited|ltd|group limited|pty)\b\.?/g, "")
    .replace(/[^a-z0-9& ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const day = (s) => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);
const host = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};
const evidence = (o) => ({
  quote: o.quote ? norm(o.quote).slice(0, 600) : null,
  // Text put together from a register's fields. It is nobody's words, so it is never shown as a quote.
  ...(o.record ? { record: norm(o.record).slice(0, 600) } : {}),
  url: /^https:\/\//.test(o.url || "") ? o.url : null,
  publisher: o.publisher || host(o.url),
  publishedAt: day(o.publishedAt),
  sourceType: o.sourceType || null,
  checkedAt: day(o.checkedAt),
});

// Osuwon organisation query: each path step is a documented supplier-to-customer link with its own quote and date.
export function readDependencies(data, origin) {
  const r = data?.result || {};
  const nodes = [],
    links = [],
    frontier = [];
  const seen = new Set();
  for (const [group, list] of [
    ["relies_on_it", r.relies_on_it],
    ["sells_to_it", r.sells_to_it],
  ]) {
    for (const item of list || []) {
      for (const step of item.path || []) {
        for (const name of [step.supplier, step.customer]) {
          const id = keyOf(name);
          if (!seen.has(id)) {
            seen.add(id);
            nodes.push({ id, name: norm(name), kind: "organisation", lei: name === item.organisation ? item.lei : undefined });
          }
        }
        links.push({
          from: keyOf(step.supplier),
          to: keyOf(step.customer),
          kind: "relationship",
          relation: `supplies ${norm(step.supplies)}`,
          service: norm(step.service) || null,
          status: "documented",
          linkStatus: step.status || null,
          evidence: [
            evidence({
              quote: step.quote,
              url: step.source_url,
              publishedAt: step.document_date,
              sourceType: step.source_type,
              checkedAt: step.checked,
            }),
          ],
          effect: item.effect || "unknown",
          openQuestion: item.question || null,
          direction: group === "relies_on_it" ? "downstream" : "upstream",
        });
      }
      frontier.push({ name: norm(item.organisation), order: item.order, direction: group, lei: item.lei || null });
    }
  }
  return {
    nodes,
    links,
    frontier,
    known: !/is not in the dataset/i.test(r.reason || ""),
    reason: norm(r.reason),
    limits: data?.limits || [],
    origin,
  };
}

// Osuwon rewind: what linked organisations later reported, quoted with the report's own date and link.
export function readAftermath(data) {
  const w = data?.result?.rewind;
  if (!w?.available) return { consequences: [], shops: [], meta: null };
  const consequences = [];
  for (const [group, list] of [
    ["relies_on_it", w.relies_on_it],
    ["sells_to_it", w.sells_to_it],
  ])
    for (const item of list || []) {
      const later = item.reported_later;
      consequences.push({
        organisation: norm(item.organisation),
        direction: group,
        supplies: norm(item.supplies),
        reported: later && typeof later === "object" ? norm(later.reported) : null,
        measure: later?.measure || null,
        evidence:
          later && typeof later === "object"
            ? (later.quotes || []).map((q) =>
                evidence({ quote: q, url: later.url, publisher: later.by, publishedAt: later.date, sourceType: "company statement" }),
              )
            : [],
        link: evidence({ quote: item.quote, url: item.source_url, publishedAt: item.document_date, sourceType: "document" }),
      });
    }
  const shops = (w.confirmed_shops || []).map((s) => ({
    shop: s.shop,
    group: s.group,
    seenBefore: s.evidence
      ? { url: s.evidence.url, captured: s.evidence.captured, host: s.evidence.host, crawl: s.evidence.crawl }
      : null,
    confirmed: s.confirmed_later
      ? evidence({ url: s.confirmed_later.url, publisher: s.confirmed_later.by, publishedAt: s.confirmed_later.date, sourceType: "notice" })
      : null,
  }));
  return {
    consequences,
    shops,
    meta: {
      label: w.label || null,
      scored: !!w.scored,
      notScored: w.not_scored || null,
      asOf: w.as_of || null,
      cutoffBasis: w.cutoff_basis || null,
      seen: w.seen || null,
      reason: norm(data?.result?.reason),
    },
  };
}

// Osuwon footing: providers visible in public DNS for up to six domains. Shared providers are exposure, not cause.
export function readInfrastructure(data) {
  const r = data?.result || {};
  const usage = [];
  for (const o of r.organisations || []) {
    const by = new Map();
    for (const rec of o.records || []) {
      if (!rec.provider) continue;
      const k = rec.provider;
      const v = by.get(k) || { provider: k, services: new Set(), recordTypes: new Set(), nsRecords: new Set(), strength: rec.strength, regions: new Set(), records: [] };
      if (rec.service) v.services.add(rec.service);
      if (rec.record_type) v.recordTypes.add(String(rec.record_type).toUpperCase());
      if (String(rec.record_type || "").toUpperCase() === "NS" && rec.record) v.nsRecords.add(normalizeDnsHost(rec.record));
      if (rec.region) v.regions.add(rec.region);
      if (rec.strength === "in use now") v.strength = "in use now";
      if (v.records.length < 3) v.records.push(`${rec.record_type} ${rec.hostname} → ${rec.record}`);
      by.set(k, v);
    }
    for (const v of by.values())
      usage.push({
        domain: o.domain,
        readAt: o.read_at || null,
        provider: v.provider,
        services: [...v.services],
        recordTypes: [...v.recordTypes],
        nsRecords: [...v.nsRecords],
        regions: [...v.regions],
        strength: v.strength,
        records: v.records,
      });
  }
  return { usage, shared: r.shared || [], reason: norm(r.reason), limits: data?.limits || [] };
}

// Osuwon outage: a labelled simulation of a provider outage for a given length.
export function readOutage(data) {
  const o = data?.result?.outage;
  if (!o) return null;
  return {
    provider: o.provider,
    duration: o.duration,
    recognised: o.recognised,
    summary: norm(o.summary),
    assumptions: o.assumptions || [],
    wouldChange: o.what_would_change_it || [],
    openQuestions: o.open_questions || [],
    organisations: (o.organisations || []).map((x) => ({
      domain: x.domain,
      affected: x.affected,
      services: (x.services || []).map((s) => ({
        service: s.service,
        hostname: s.hostname,
        relies: s.relies,
        exposure: s.exposure,
        effect: norm(s.effect),
      })),
    })),
  };
}

// Spillway: confirmed, estimated and unknown spending shifts. A loss at one company is never counted as a gain at another.
export function readSpending(data) {
  if (!data || typeof data !== "object") return null;
  const rows = (list, basis) =>
    (list || []).map((x) => ({
      id: x.id,
      company: norm(x.company),
      phase: x.phase,
      basis,
      linked: !!x.linked_to_incident,
      measure: x.measure || null,
      estimatedBy: x.estimated_by || null,
      topic: x.topic || null,
      evidence: evidence({ quote: x.quote, url: x.url, publisher: x.publisher, publishedAt: x.published, sourceType: x.source_type }),
      amount: spendingAmount(x.measure, x.quote, amountOf(x.quote)),
    }));
  return {
    status: data.status,
    incident: data.incident || null,
    asOf: data.as_of || null,
    confirmed: rows(data.confirmed, "confirmed"),
    estimated: rows(data.estimated, "estimated"),
    statements: rows(data.statements, "statement"),
    unknown: data.unknown || [],
    competitors: (data.competitors || []).map((c) => ({
      name: norm(c.name),
      ticker: c.ticker || null,
      gain: c.gain_from_incident,
      figure: c.figure,
      evidence: c.evidence || [],
    })),
    brief: norm(data.brief).slice(0, 300),
  };
}

// Reads "$180 million", "$10 million and $20 million" or "A$360m" from a quote. Returns AUD millions or null.
export function amountOf(text) {
  const t = String(text || "");
  const range = t.match(/\$\s?(\d[\d,.]*)\s*(million|billion|m|bn)?\s*(?:and|to|-|–)\s*\$\s?(\d[\d,.]*)\s*(million|billion|m|bn)/i);
  const scale = (u) => (/^b/i.test(u || "") ? 1000 : 1);
  if (range) {
    const lo = Number(range[1].replace(/,/g, "")) * scale(range[2] || range[4]);
    const hi = Number(range[3].replace(/,/g, "")) * scale(range[4]);
    return Number.isFinite(lo) && Number.isFinite(hi) ? { low: lo, high: hi, currency: "AUD", unit: "million" } : null;
  }
  const one = t.match(/\$\s?(\d[\d,.]*)\s*(million|billion|m\b|bn\b)/i);
  if (!one) return null;
  const v = Number(one[1].replace(/,/g, "")) * scale(one[2]);
  return Number.isFinite(v) ? { low: v, high: v, currency: "AUD", unit: "million" } : null;
}

// ASX announcements: dated headlines and links for an issuer in a period.
export function readDisclosures(data) {
  if (!data || data.filing_count == null) return { listed: false, filings: [], code: null };
  const filings = (data.filings || []).map((f, i) => {
    const m = String(f).match(/^(\d{4}-\d{2}-\d{2})\s+(.*?)(\s*\(price-sensitive\))?$/);
    return {
      date: m?.[1] || null,
      headline: norm(m?.[2] || f),
      priceSensitive: !!m?.[3],
      url: data.urls?.[i] || null,
    };
  });
  return { listed: true, code: data.asx_code || null, company: data.company || null, filings, verified: !!data.verified };
}

// Sentences in a document that mention the origin, a cyber incident or a financial effect. Figures first.
const LIGATURES = { "ﬁ": "fi", "ﬂ": "fl", "ﬀ": "ff", "ﬃ": "ffi", "ﬄ": "ffl" };
const BOILERPLATE = /ASX Market Announcements Off|Please see attached|Authorised by|For further information|This announcement has been authorised|For personal use only|Investor (and|&) Media Enquiries/i;
// `names` is for company names and tickers, matched as whole words. Otherwise the words are stems ("suppl").
export function relevantSentences(text, words, max = 5, { names = false } = {}) {
  const clean = norm(String(text || "").replace(/[ﬁﬂﬀﬃﬄ]/g, (c) => LIGATURES[c])).replace(/^.*?NSW 2000 /, "");
  const parts = clean
    .split(/(?<=[.!?])\s+(?=[A-Z"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 40 && s.length < 520 && !BOILERPLATE.test(s));
  const re = new RegExp(words.filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i");
  const hits = parts.filter((s) => (names ? words.filter(Boolean).some((w) => hasName(s, w)) : re.test(s)));
  const scored = hits.map((s, i) => [s, (amountOf(s) ? 0 : 1) * 1000 + i]);
  return scored.sort((a, b) => a[1] - b[1]).slice(0, max).map((x) => x[0]);
}

// AEMO's grid emergency notices, one entry per region asked. supplyLost is true, false or null; null means AEMO's
// notices do not settle it or could not all be read, and is never shown as "no loss". Figures are region-wide.
// A region whose answer is malformed (a null region, event or notice) is left out, so the caller reports it as unknown.
export function readGridEvents(data) {
  const list = Array.isArray(data?.regions) ? data.regions : data?.region ? [data] : [];
  return list.flatMap((r) => {
    try {
      return [readGridRegion(r)];
    } catch {
      return [];
    }
  });
}
// A list may be left out; anything else in its place, or an entry that is not an object, is malformed. Without this a
// bare string where an event belongs would be drawn as a grid event.
function records(list) {
  if (list == null) return [];
  if (!Array.isArray(list) || !list.every((x) => x && typeof x === "object" && !Array.isArray(x))) throw Error("malformed");
  return list;
}
function readGridRegion(r) {
  return {
    region: r.region,
    window: { start: r.window?.start || null, end: r.window?.end || null },
    supplyLost: typeof r.supply_lost === "boolean" ? r.supply_lost : null,
    noticesChecked: r.notices_checked ?? null,
    noticesUnread: r.notices_unread ?? null,
    reason: norm(r.reason),
    events: records(r.events).map((e) => ({
      title: norm(e.title),
      at: e.event_time_utc || null,
      supplyLost: typeof e.supply_lost === "boolean" ? e.supply_lost : null,
      loadMw: e.supply_lost === true && Number.isFinite(e.load_mw) ? e.load_mw : null,
      loadPctOfRegion: e.region_share?.load_lost_pct_of_region ?? null,
      outageHours: Number.isFinite(e.outage_hours) ? e.outage_hours : null,
      cause: e.cause ? norm(e.cause) : null,
      // AEMO's sentence sits on the first notice; follow-ups are kept as links with their own dates.
      evidence: records(e.notices).map((n, i) => ({
        ...evidence({ quote: i === 0 ? e.aemo_says : null, url: n.url, publisher: "AEMO", publishedAt: n.published_utc, sourceType: "market notice" }),
        noticeId: n.notice_id ?? null,
      })),
    })),
    siteNote: norm(r.site_note),
    scope: norm(r.scope),
  };
}

// A region's wholesale price for one five-minute interval. Prices can be zero or below. Null when the answer is for
// another region or its Australian-dollar figure or time is missing.
export function readGridPrice(data, region) {
  const m = /^(-?\d+(?:\.\d+)?) AUD\/MWh$/.exec(String(data?.original_price ?? ""));
  const at = Date.parse(data?.interval_start);
  if (!m || !Number.isFinite(at) || data.node_or_zone !== region) return null;
  return { region, audPerMwh: Number(m[1]), at: new Date(at).toISOString(), url: /^https:\/\//.test(data.source_url || "") ? data.source_url : null };
}

// Storm risk for the hours ahead. Null unless the level, the gust and the window are all there.
export function readStorm(data) {
  const level = ["LOW", "MODERATE", "HIGH", "SEVERE"].find((x) => x === data?.risk_level);
  if (!level || !Number.isFinite(data.peak_gust_kmh) || !data.window) return null;
  return { place: norm(data.location), level, gustKmh: Math.round(data.peak_gust_kmh), estimated: /\(estimated\)/.test(data.answer || ""), window: norm(data.window), url: /^https:\/\//.test(data.full_answer || "") ? data.full_answer : null };
}

// Storm Rider writes its grades in lower case and sends the same other fields.
export const readSecondStorm = (data) => readStorm(data && { ...data, risk_level: String(data.risk_level || "").toUpperCase() });

export function readPrice(data) {
  if (!data || !Number.isFinite(data.price_aud)) return null;
  return {
    code: data.asx_code || data.ticker,
    company: data.company || null,
    priceAud: data.price_aud,
    previousCloseAud: data.previous_close_aud ?? null,
    dayChangePct: data.day_change_pct ?? null,
    marketStatus: data.market_status || null,
    asOf: data.as_of || null,
    answer: norm(data.answer).slice(0, 400),
  };
}

// Reported annual revenue (asx-company-facts #7055). Only an Australian-dollar figure with its financial year is used.
export function readRevenue(data) {
  const aud = Number(data?.revenue_aud);
  // The currency must be said: an unnamed one is not taken to be Australian dollars.
  if (!data || !Number.isFinite(aud) || aud <= 0 || data.revenue_currency !== "AUD" || !/^\d{4}-\d{2}-\d{2}/.test(data.revenue_year_end || "")) return null;
  return {
    code: data.asx_code || null,
    aud,
    period: data.revenue_period || null,
    yearEnd: String(data.revenue_year_end).slice(0, 10),
    reportedAfter: data.revenue_reported_after_date === true,
    url: data.revenue_source || null,
  };
}

// A day's share of a year's revenue: the gross amount at stake if every sale stopped. Not a loss.
export const revenueAtStake = (aud, days) => (aud * days) / 365;

export function readHeadlines(data) {
  return (data?.items || data?.articles || [])
    .map((i) => ({
      title: norm(i.title),
      url: i.url,
      publisher: i.publisher || i.source || null,
      publishedAt: i.published_at || null,
      snippet: norm(i.snippet).slice(0, 240) || null,
    }))
    .filter((i) => i.title && /^https:\/\//.test(i.url || ""))
    .slice(0, 12);
}

export function readObligations(data) {
  const rep = data?.reporting;
  return {
    summary: norm(data?.summary),
    reporting: norm(rep?.answer),
    deadlines: (rep?.deadlines || []).map((d) => ({
      rule: d.rule,
      reportTo: d.report_to,
      report: d.report,
      applies: d.applies,
      needs: d.needs || [],
    })),
    missing: data?.missing || [],
    simulated: !!data?.simulated,
  };
}

// Long register text, cut at a word and marked as cut.
const brief = (s, max = 120) => {
  const t = norm(s);
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, "")}…` : t;
};

// MONEY OWED (#7116): AusTender federal contract counterparties and published tenant or partner lists.
export function readContracts(data, origin) {
  if (!data || typeof data !== "object") return { nodes: [], links: [], answer: "", known: false };
  const orgName = norm(
    data.organisation ||
      data.customers?.matched?.[0]?.name ||
      data.suppliers?.matched?.[0]?.name ||
      origin?.replace(/^org:/, "") ||
      "",
  );
  const orgId = origin || keyOf(orgName);
  const nodes = [];
  const links = [];
  const seen = new Set();
  const addNode = (name, extra = {}) => {
    const cleanName = norm(name);
    if (!cleanName) return null;
    const id = keyOf(cleanName);
    if (!seen.has(id)) {
      seen.add(id);
      nodes.push({ id, name: cleanName, kind: "organisation", ...extra });
    }
    return id;
  };

  for (const [group, list, dir] of [
    ["customers", data.customers?.top || [], "downstream"],
    ["suppliers", data.suppliers?.top || [], "upstream"],
  ]) {
    for (const item of list.slice(0, 12)) {
      const cname = norm(item.counterpart);
      const cid = addNode(cname);
      if (!cid) continue;
      const notice = item.largest || item.latest || {};
      const noticeId = notice.notice || "";
      const aud = Number.isFinite(item.total_aud) ? `AUD ${(item.total_aud / 1e6).toFixed(2)}M` : "AusTender notice";
      const service = norm(notice.for) || "federal contract";
      links.push({
        from: dir === "downstream" ? orgId : cid,
        to: dir === "downstream" ? cid : orgId,
        kind: "relationship",
        relies: true,
        relation: `relies on ${dir === "downstream" ? orgName : cname} (${service})`,
        service,
        status: "documented",
        direction: dir,
        totalAud: item.total_aud ?? null,
        evidence: [
          evidence({
            record: `${cname} and ${orgName}: ${item.contracts || 1} AusTender contract notice(s), ${aud} in total.${noticeId ? ` Largest: ${noticeId}, ${service}.` : ""}`,
            url: notice.source_url,
            publisher: "AusTender (Department of Finance)",
            publishedAt: notice.published,
            sourceType: "contract register record",
          }),
        ],
        openQuestion: `If ${dir === "downstream" ? orgName : cname} is disrupted, does ${dir === "downstream" ? cname : orgName} have another supplier of ${service}?`,
      });
    }
  }

  for (const [group, dir] of [
    [data.disclosed?.relies_on_it || [], "downstream"],
    [data.disclosed?.it_relies_on || [], "upstream"],
  ]) {
    for (const block of group) {
      for (const item of block.list || []) {
        const cname = norm(item.counterpart);
        const cid = addNode(cname);
        if (!cid) continue;
        // A tenant of a wharf the list itself says is not used for commercial shipping is not shown as relying on it.
        const unclear = /not used for commercial shipping/i.test(item.detail || "");
        links.push({
          from: dir === "downstream" ? orgId : cid,
          to: dir === "downstream" ? cid : orgId,
          kind: "relationship",
          relies: true,
          ...(unclear ? { unclear: true } : {}),
          relation: unclear
            ? `is a listed tenant of ${orgName}, use unclear: ${brief(item.detail)}`
            : `relies on ${dir === "downstream" ? orgName : cname} (${brief(item.detail || item.relation || "published link")})`,
          service: brief(item.detail) || null,
          status: "documented",
          direction: dir,
          evidence: [
            evidence({
              // The list's "as at" date is stated as such. It is not a publication date and does not stand in for one.
              record: `${block.source || "Published list"}: ${[cname, item.relation, item.detail].filter(Boolean).join("; ")}${item.page ? ` (page ${item.page})` : ""}${block.dated ? `, ${block.dated}` : ""}.`,
              url: item.source_url,
              publishedAt: item.published,
              sourceType: "published list record",
            }),
          ],
          openQuestion: `Does disruption at ${orgName || "the source"} interrupt operations for ${cname}?`,
        });
      }
    }
  }

  return {
    nodes,
    links,
    answer: norm(data.answer),
    coverage: data.coverage || null,
    // Where the miner returns only part of what it counts.
    partial: [
      { what: "federal buyers", shown: data.customers?.top?.length || 0, total: data.customers?.counterparts || 0 },
      ...(data.disclosed?.relies_on_it || []).map((b) => ({ what: "names on the published list", shown: b.list?.length || 0, total: b.count || 0 })),
    ].filter((p) => p.shown && p.total > p.shown),
    known: links.length > 0,
  };
}

// Countersign Maritime (#6596): port wait estimate, congestion, stevedores and exposed sectors.
export function readPort(data) {
  if (!data || typeof data !== "object" || !data.port) return null;
  return {
    port: norm(data.port),
    locode: data.locode || null,
    state: data.state || null,
    role: norm(data.role),
    stevedores: Array.isArray(data.stevedores) ? data.stevedores.map(norm).filter(Boolean) : [],
    sociCriticalInfrastructure: Boolean(data.soci_critical_infrastructure),
    exposedIndustries: Array.isArray(data.exposed_industries)
      ? data.exposed_industries.map(norm).filter(Boolean)
      : [],
    waitHours: Number.isFinite(data.wait_hours) ? data.wait_hours : null,
    waitHoursBasis: data.wait_hours_basis || null,
    congestionLevel: data.congestion_level || null,
    vesselsWaitingMeasured: Boolean(data.vessels_waiting_measured),
    sources: Array.isArray(data.sources) ? data.sources.map(norm) : [],
    caveats: Array.isArray(data.caveats) ? data.caveats.map(norm) : [],
    answer: norm(data.answer),
    asOf: day(data.as_of),
  };
}

// Canonical provider names aligned with the cascades' provider nodes (provider:amazon, provider:microsoft, etc.).
const ENRICH_PROVIDERS = [
  [/^aws\b|amazon/i, "Amazon"],
  [/^microsoft\b|azure/i, "Microsoft"],
  [/^google\b/i, "Google"],
  [/^akamai\b/i, "Akamai"],
  [/^cloudflare\b/i, "Cloudflare"],
  [/^fastly\b/i, "Fastly"],
  [/^yotpo\b/i, "Yotpo"],
  [/^shopify\b/i, "Shopify"],
  [/^salesforce\b/i, "Salesforce"],
  [/^proofpoint\b/i, "Proofpoint"],
  [/^mimecast\b/i, "Mimecast"],
  [/^okta\b/i, "Okta"],
  [/^zendesk\b/i, "Zendesk"],
  [/^segment\b/i, "Segment"],
];

function canonicalProvider(vendor) {
  const clean = norm(vendor);
  if (!clean) return null;
  for (const [re, name] of ENRICH_PROVIDERS) if (re.test(clean)) return name;
  return clean;
}

// TXT ownership tokens (ms=, google-site-verification=, apple-domain-verification= and the like) do not show a service
// is in active use.
const VERIFICATION_ONLY = /^DNS record:\s*TXT\s+(?:ms=|[a-z0-9._-]*(?:verification|verify)[a-z0-9._-]*=)/i;
const STRENGTHS = ["no evidence", "verification only", "in use now"];

// Countersign Enrich (#6763): SaaS, CDN, cloud and email providers observed on one domain from DNS and HTTP.
export function readEnrichment(data) {
  if (!data || typeof data !== "object") return { domain: null, checkedAt: null, providers: [] };
  const by = new Map();
  for (const item of Array.isArray(data.shared_infrastructure) ? data.shared_infrastructure : []) {
    const provider = canonicalProvider(item?.vendor);
    if (!provider) continue;
    const ev = norm(item.evidence);
    const cat = norm(item.category) || "infrastructure";
    // With no record to show for it, a name is not evidence of use.
    const strength = !ev ? "no evidence" : VERIFICATION_ONLY.test(ev) ? "verification only" : "in use now";
    const cur = by.get(provider) || { provider, vendor: norm(item.vendor), categories: new Set(), evidence: [], strength: "no evidence" };
    cur.categories.add(cat);
    if (STRENGTHS.indexOf(strength) > STRENGTHS.indexOf(cur.strength)) cur.strength = strength;
    if (ev && cur.evidence.length < 3 && !cur.evidence.includes(ev)) cur.evidence.push(ev);
    by.set(provider, cur);
  }
  return {
    domain: typeof data.domain === "string" && data.domain.trim() ? data.domain.trim().toLowerCase() : null,
    checkedAt: day(data.checked_at),
    providers: [...by.values()].map((x) => ({
      provider: x.provider,
      vendor: x.vendor,
      categories: [...x.categories],
      evidence: x.evidence,
      strength: x.strength,
    })),
  };
}

const normalizeDnsHost = (v) => norm(v).toLowerCase().replace(/\.+$/, "");

// Hostname suffixes seen in NS, MX and TXT answers, mapped to the same canonical provider names as Osuwon Footing.
const DNS_HOST_PROVIDERS = [
  [/(?:^|\.)akam(?:ai)?\.net\.?$/i, "Akamai"],
  [/(?:^|\.)awsdns-\d+\.(?:com|net|org|co\.uk)\.?$/i, "Amazon"],
  [/(?:^|\.)cloudflare\.com\.?$/i, "Cloudflare"],
  [/(?:^|\.)azure-dns\.(?:com|net|org|info)\.?$/i, "Microsoft"],
  [/(?:^|\.)(?:outlook|protection\.outlook)\.com\.?$/i, "Microsoft"],
  [/(?:^|\.)(?:aspmx\.l\.google\.com|googlemail\.com|googledomains\.com|google\.com)\.?$/i, "Google"],
  [/(?:^|\.)pphosted\.com\.?$/i, "Proofpoint"],
  [/(?:^|\.)mimecast\.com\.?$/i, "Mimecast"],
  [/(?:^|\.)iphmx\.com\.?$/i, "Cisco"],
  [/(?:^|\.)cscdns\.net\.?$/i, "CSC"],
  [/(?:^|\.)dynect\.net\.?$/i, "Oracle Dyn"],
  [/(?:^|\.)ultradns\.(?:com|net|org|biz|info)\.?$/i, "UltraDNS"],
  [/(?:^|\.)domaincontrol\.com\.?$/i, "GoDaddy"],
  [/(?:^|\.)fastly\.net\.?$/i, "Fastly"],
  [/(?:^|\.)impervadns\.net\.?$/i, "Imperva"],
];

function providerFromDnsValue(value, recordType) {
  const raw = norm(value);
  if (!raw) return null;
  if (recordType === "MX") {
    const parts = raw.split(/\s+/);
    const hostPart = parts[parts.length - 1];
    for (const [re, name] of DNS_HOST_PROVIDERS) if (re.test(hostPart)) return name;
    return null;
  }
  if (recordType === "NS") {
    for (const [re, name] of DNS_HOST_PROVIDERS) if (re.test(raw)) return name;
    return null;
  }
  return null;
}

// SkyClaim DNS Lookup (#6769): independent DNS-over-HTTPS record read used to cross-check Osuwon Footing (#7039).
export function readDnsCheck(data) {
  if (!data || typeof data !== "object") {
    return { domain: null, recordType: null, hasRecord: false, dnsStatus: null, adValidated: null, resolver: null, values: [], hosts: [], providers: [], records: [] };
  }
  const recordType = typeof data.record_type === "string" ? data.record_type.toUpperCase() : null;
  const domain = typeof data.domain === "string" && data.domain.trim()
    ? data.domain.trim().toLowerCase()
    : typeof data.name === "string" && data.name.trim()
      ? data.name.trim().toLowerCase()
      : null;
  const records = Array.isArray(data.records) ? data.records.filter((r) => r && typeof r === "object") : [];
  const rawValues = Array.isArray(data.values) && data.values.length
    ? data.values
    : records.map((r) => r.data);
  const values = rawValues.map(norm).filter(Boolean);
  const hosts = [...new Set(values.map(normalizeDnsHost).filter(Boolean))].sort();
  const providers = [...new Set(values.map((v) => providerFromDnsValue(v, recordType)).filter(Boolean))];
  return {
    domain,
    recordType,
    hasRecord: Boolean(data.has_record ?? values.length > 0),
    dnsStatus: Number.isInteger(data.dns_status) ? data.dns_status : null,
    adValidated: typeof data.ad_validated === "boolean" ? data.ad_validated : null,
    resolver: typeof data.resolver === "string" ? data.resolver : null,
    values: values.slice(0, 8),
    hosts,
    providers,
    records: records.slice(0, 6).map((r) => ({
      name: norm(r.name),
      type: recordType,
      data: norm(r.data),
      ttl: Number.isFinite(r.ttl) ? r.ttl : null,
    })),
  };
}

// Compares Osuwon Footing (#7039) records/providers against SkyClaim DNS (#6769) for the same domain and record type.
// Checks raw NS hostnames first so unlisted name servers (e.g. Telstra, Pega, IBM) agree when records match.
// Failed lookups or unrecognised name servers report "not-checked" rather than a disagreement.
// When recognised providers genuinely conflict, never drops either side or picks a winner.
export function compareDnsProviders({ domain, recordType = "NS", footingProviders = [], footingHosts = [], dns }) {
  const fMap = new Map();
  for (const p of footingProviders) {
    const clean = canonicalProvider(p);
    if (clean) fMap.set(clean.toLowerCase(), clean);
  }
  const dMap = new Map();
  for (const p of dns?.providers || []) {
    const clean = canonicalProvider(p);
    if (clean) dMap.set(clean.toLowerCase(), clean);
  }
  const footing = [...fMap.values()].sort();
  const dnsCheck = [...dMap.values()].sort();
  const fHosts = [...new Set(footingHosts.map(normalizeDnsHost).filter(Boolean))].sort();
  const dHosts = [...new Set((dns?.hosts?.length ? dns.hosts : dns?.values || []).map(normalizeDnsHost).filter(Boolean))].sort();
  const label = (list) => (list.length ? list.join(", ") : "none recognised");

  // Failed, errored or empty DNS lookups are reported as not checked, never as a disagreement.
  if (!dns || (dns.dnsStatus !== null && dns.dnsStatus !== 0) || (!dns.hasRecord && !dHosts.length) || (footing.length > 0 && !dHosts.length)) {
    const detail = !dns
      ? "no response"
      : dns.dnsStatus !== null && dns.dnsStatus !== 0
        ? `DNS status ${dns.dnsStatus}`
        : `no usable ${recordType} records returned`;
    return {
      domain,
      recordType,
      status: "not-checked",
      matched: null,
      disagreed: false,
      footing,
      dnsCheck,
      footingHosts: fHosts,
      dnsHosts: dHosts,
      agreed: [],
      onlyFooting: [],
      onlyDns: [],
      result: `Not checked: SkyClaim DNS (#6769) lookup for ${domain} (${detail}).`,
    };
  }

  if (!footing.length && !fHosts.length && !dnsCheck.length && !dHosts.length) {
    return {
      domain,
      recordType,
      status: "agreed",
      matched: true,
      disagreed: false,
      footing,
      dnsCheck,
      footingHosts: fHosts,
      dnsHosts: dHosts,
      agreed: [],
      onlyFooting: [],
      onlyDns: [],
      result: `Agreed with Osuwon Footing (#7039): no ${recordType} records observed for ${domain}`,
    };
  }

  // Raw hostname match first: handles Telstra, Pega, IBM and any self-hosted or unlisted name server.
  if (fHosts.length > 0 && dHosts.length > 0) {
    const overlapping = fHosts.filter((h) => dHosts.includes(h));
    if (overlapping.length === fHosts.length || overlapping.length === dHosts.length) {
      const agreed = footing.length ? footing : overlapping;
      return {
        domain,
        recordType,
        status: "agreed",
        matched: true,
        disagreed: false,
        footing,
        dnsCheck: dnsCheck.length ? dnsCheck : agreed,
        footingHosts: fHosts,
        dnsHosts: dHosts,
        agreed,
        onlyFooting: [],
        onlyDns: [],
        result: footing.length
          ? `Agreed with Osuwon Footing (#7039) on ${label(footing)} (${recordType}: ${overlapping.slice(0, 2).join(", ")})`
          : `Agreed with Osuwon Footing (#7039) on ${recordType} records (${overlapping.slice(0, 2).join(", ")})`,
      };
    }
  }

  const agreed = footing.filter((p) => dMap.has(p.toLowerCase()));
  const onlyFooting = footing.filter((p) => !dMap.has(p.toLowerCase()));
  const onlyDns = dnsCheck.filter((p) => !fMap.has(p.toLowerCase()));

  // Both sides recognise providers and agree completely (e.g. different numbered servers of the same provider).
  if (footing.length > 0 && dnsCheck.length > 0 && onlyFooting.length === 0 && onlyDns.length === 0) {
    return {
      domain,
      recordType,
      status: "agreed",
      matched: true,
      disagreed: false,
      footing,
      dnsCheck,
      footingHosts: fHosts,
      dnsHosts: dHosts,
      agreed,
      onlyFooting,
      onlyDns,
      result: `Agreed with Osuwon Footing (#7039) on ${label(agreed)} (${recordType})`,
    };
  }

  // If either side returned name servers outside our provider map and raw hosts did not overlap, do not invent a disagreement.
  if (dnsCheck.length === 0 || footing.length === 0) {
    return {
      domain,
      recordType,
      status: "not-checked",
      matched: null,
      disagreed: false,
      footing,
      dnsCheck,
      footingHosts: fHosts,
      dnsHosts: dHosts,
      agreed: [],
      onlyFooting: [],
      onlyDns: [],
      result: `Not checked: unrecognised ${recordType} name servers (${dHosts.slice(0, 2).join(", ") || "none"}) cannot be matched against Footing (#7039) (${label(footing)}).`,
    };
  }

  return {
    domain,
    recordType,
    status: "disagreed",
    matched: false,
    disagreed: true,
    footing,
    dnsCheck,
    footingHosts: fHosts,
    dnsHosts: dHosts,
    agreed,
    onlyFooting,
    onlyDns,
    result: `Disagreement on ${recordType}: Footing (#7039) saw ${label(footing)}; SkyClaim DNS (#6769) saw ${label(dnsCheck)}. Both kept for review.`,
  };
}
