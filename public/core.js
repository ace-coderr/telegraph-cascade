// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Pure cascade functions shared by the browser and the API, so both show the same intelligence.

export const STATUS = {
  origin: { label: "Origin incident", rank: 0, tone: "origin" },
  confirmed: { label: "Confirmed by the organisation", rank: 1, tone: "confirmed" },
  reported: { label: "Reported, unverified", rank: 3, tone: "reported" },
  stated: { label: "Named in the company's own disclosure", rank: 2, tone: "stated" },
  estimated: { label: "Estimate by a named source", rank: 2, tone: "estimated" },
  documented: { label: "Documented dependency, effect unknown", rank: 4, tone: "documented" },
  observed: { label: "Observed in public DNS", rank: 5, tone: "observed" },
  conditional: { label: "Applies if conditions are met", rank: 6, tone: "conditional" },
  simulated: { label: "Simulation", rank: 7, tone: "simulated" },
  unaffected: { label: "Reported unaffected", rank: 8, tone: "unaffected" },
  unknown: { label: "Unknown", rank: 9, tone: "unknown" },
};
export const KINDS = {
  dependency: "Supply chain",
  demand: "Demand and revenue",
  effect: "Reported effect",
  infrastructure: "Shared infrastructure",
  obligation: "Regulatory",
  market: "Investor reaction",
  lead: "Media lead",
  outage: "Simulated outage",
};
export const strongest = (a, b) => ((STATUS[a]?.rank ?? 9) <= (STATUS[b]?.rank ?? 9) ? a : b);

// A link as it stood: only the evidence and findings published by then, and the status those support.
function linkAsOf(l, findings, by, market) {
  const findingIds = (l.findingIds || []).filter((id) => findings.has(id));
  const known = findingIds.map((id) => findings.get(id));
  const evidence = (l.evidence || []).map((e) => (l.kind === "market" && market ? { ...e, publishedAt: market.latest?.date } : e)).filter((e) => e && by(e.publishedAt));
  // A documented relationship or a DNS record stands on its evidence alone. An effect or demand link needs a finding.
  const alone = { dependency: "documented", infrastructure: "observed", market: "observed" }[l.kind];
  if (!known.length && !(alone && evidence.length)) return null;
  const best = (list) => list.map((f) => f.status).reduce((a, b) => strongest(a, b));
  const out = { ...l, findingIds, evidence, status: known.length ? best(known) : alone };
  const documented = known.filter((f) => f.kind === "dependency");
  if (documented.length && !documented.some((f) => f.statement.startsWith(l.relation))) out.relation = documented[0].statement.replace(/( \([^)]*\))?\.$/, "");
  if (l.money) out.money = known.some((f) => f.kind === "demand") ? l.money : null;
  if (l.effects)
    out.effects = l.effects.flatMap((e) => {
      const same = known.filter((f) => f.kind === e.kind && (e.kind !== "dependency" || f.statement.startsWith(e.relation)));
      return same.length ? [{ ...e, status: best(same) }] : [];
    });
  return out;
}

/** Only what was published by `date` (YYYY-MM-DD). Links documented before the incident appear from its start. */
export function projectAsOf(graph, date) {
  if (!date) return graph;
  const by = (d) => !!d && d <= date;
  const findings = graph.findings.filter((f) => by(f.publishedAt)).map((f) => ({ ...f, evidence: (f.evidence || []).filter((e) => e && by(e.publishedAt)) }));
  const known = new Map(findings.map((f) => [f.id, f]));
  const beneficiaries = new Set(findings.filter((f) => f.kind === "demand").map((f) => f.subject));
  const keepNode = new Set(graph.nodes.filter((n) => n.depth === 0 || by(n.firstSeen)).map((n) => n.id));
  const markets = new Map(graph.nodes.filter((n) => n.market && keepNode.has(n.id)).map((n) => [n.id, marketAsOf(n.market, date)]));
  const links = graph.links
    .filter((l) => by(l.firstSeen) && keepNode.has(l.from) && keepNode.has(l.to))
    .map((l) => linkAsOf(l, known, by, markets.get(l.to)))
    .filter(Boolean);
  // Answers and call records were written by a later run, so a question keeps only what it asked.
  const questions = graph.questions.filter((q) => findings.some((f) => f.questionId === q.id)).map(({ answer, ...q }) => q);
  const asked = new Set([...questions.flatMap((q) => q.callIds || []), ...findings.map((f) => f.callId)]);
  const questionIds = new Set(questions.map((q) => q.id));
  const linked = new Set(links.flatMap((l) => [l.from, l.to]));
  const nodes = graph.nodes
    .filter((n) => n.depth === 0 || (keepNode.has(n.id) && linked.has(n.id)))
    .map((n) => {
      const timeline = (n.timeline || []).filter((t) => t.at <= date);
      const current = timeline.at(-1);
      // Known by then through an earlier document, but nothing reported yet: a documented link, effect unknown.
      const fallback = n.kind === "organisation" ? "documented" : n.status;
      return {
        ...n,
        status: n.depth === 0 ? n.status : current?.status || fallback,
        money: (n.money || []).filter((m) => by(m.publishedAt)).map((m) => (m.alsoReportedBy ? { ...m, alsoReportedBy: m.alsoReportedBy.filter((x) => by(x.publishedAt)) } : m)),
        market: markets.get(n.id) || n.market,
        price: date < new Date().toISOString().slice(0, 10) ? null : n.price,
        tags: (n.tags || []).filter((t) => t !== "possible beneficiary" || beneficiaries.has(n.id)),
        questionIds: (n.questionIds || []).filter((id) => questionIds.has(id)),
        open: [],
        timeline,
      };
    });
  const depths = recomputeDepths(nodes, links);
  // The same rule as the live map, on what had been published by this day.
  const seen = applyStanding({ nodes: nodes.map((n) => ({ ...n, depth: depths.get(n.id) ?? n.depth })), links, findings });
  return {
    ...graph,
    asOf: date,
    nodes: seen.nodes,
    links: seen.links,
    findings,
    questions,
    calls: (graph.calls || []).filter((c) => asked.has(c.id)),
    stats: stats({ nodes: seen.nodes, links: seen.links, findings }),
  };
}

/** Forecasts issued by `date`, with an outcome only if it was also known by then. */
export function forecastsAsOf(rows, date) {
  if (!date) return rows;
  return rows.filter((r) => r.issuedAt <= date).map((r) => (r.resolvedAt && r.resolvedAt <= date ? r : { ...r, outcome: null, resolvedAt: null, source: null }));
}

/** Investor reaction recomputed with only the closes available on `date`. */
export function marketAsOf(m, date) {
  const series = (m.series || []).filter((x) => x[0] <= date);
  const index = (m.indexSeries || []).filter((x) => x[0] <= date);
  if (series.length < 2 || index.length < 2) return { ...m, series, indexSeries: index, stockPct: 0, marketPct: 0, abnormalPct: 0, sessions: 0, latest: m.base, pending: true };
  const pct = (a, b) => Number(((a / b - 1) * 100).toFixed(2));
  const [base, last] = [series[0], series.at(-1)];
  const [ib, il] = [index[0], index.filter((x) => x[0] <= last[0]).at(-1) || index.at(-1)];
  const stockPct = pct(last[1], base[1]),
    marketPct = pct(il[1], ib[1]);
  return { ...m, series, indexSeries: index, latest: { date: last[0], close: last[1] }, stockPct, marketPct, abnormalPct: Number((stockPct - marketPct).toFixed(2)), sessions: series.length - 1 };
}

export function recomputeDepths(nodes, links) {
  const origin = nodes.find((n) => n.depth === 0);
  const depth = new Map(origin ? [[origin.id, 0]] : []);
  const out = new Map();
  for (const l of links) {
    if (!out.has(l.from)) out.set(l.from, []);
    if (!out.has(l.to)) out.set(l.to, []);
    out.get(l.from).push(l.to);
    out.get(l.to).push(l.from);
  }
  const queue = origin ? [origin.id] : [];
  while (queue.length) {
    const id = queue.shift();
    for (const next of out.get(id) || [])
      if (!depth.has(next)) {
        depth.set(next, depth.get(id) + 1);
        queue.push(next);
      }
  }
  return depth;
}

// A regulator is owed a report that may be due. It is not affected, so it has no standing and no order number.
export const regulator = (n) => n.kind === "regulator";

/**
 * Affected, or only related. A consequence needs a source saying the organisation was affected (or gained), and
 * tying that to the incident or to an organisation already counted. Anything else is possible exposure: it has no
 * order number, only the number of links between it and the origin.
 */
// Revenue is "at stake" only for a company the incident reached: not one that may gain sales, nor possible exposure.
export const revenueCounts = (n) => n.kind !== "market" && n.revenue?.aud > 0 && n.standing !== "possible" && !(n.tags || []).includes("possible beneficiary");

export const beneficiary = (n) => (n.tags || []).includes("possible beneficiary");
/** The figure published for what a beneficiary gained, if there is one. */
export const gained = (n) => (beneficiary(n) && (n.money || []).find((m) => m.low != null && m.sign > 0)) || null;
/** An amount that applies only if something happens ("if the disruption lasts ..."). It is not a loss or gain so far. */
export const conditional = (m) => /\bif\b/i.test(m.measure || "");

// A statement that is only an assumption, or that says the effect is not known or not yet seen, never counts as affected.
const ASSUMPTION = /\bassum(?:e|es|ed|ing|ption|ptions)\b/i;
const UNKNOWN = /\b(?:uncertain(?:ty)?|unclear|not yet known|whether|will depend)\b/i;
// Lower case only, because "May" is a month. A sentence that also says what did happen is not held back by these.
const MAYBE = /\b(?:may|might|could|possibly|potentially|likely|expects?|expected|anticipat\w+)\b/;
const HAPPENED = /\b(?:is|are|was|were|has been|have been)\s+(?:\w+ly\s+)?(?:affected|impacted|disrupted)\b|\b(?:has|have)\s+(?:affected|impacted|disrupted|caused)\b|\bcaused\b/i;

export function hedge(text) {
  const s = String(text || "");
  if (ASSUMPTION.test(s)) return "assumption";
  return UNKNOWN.test(s) || (MAYBE.test(s) && !HAPPENED.test(s)) ? "uncertain" : null;
}
// Older saved maps hold some sectors with no quote beside them; their statement repeats the sentence.
const REPEATED = /(?:among those affected|in an assumption|in an uncertain statement): "([\s\S]+)"$/;
function quotesOf(f) {
  const quotes = (f.evidence || []).map((e) => e?.quote).filter(Boolean);
  const repeated = !quotes.length && REPEATED.exec(f.statement || "")?.[1];
  return repeated ? [repeated] : quotes;
}
/** Why a finding cannot count: every sentence it quotes is an assumption or uncertain. One plain sentence is enough. */
export function hedged(f) {
  const said = quotesOf(f).flatMap((q) => q.split(/(?<=[.!?])\s+(?=[A-Z"“])/)).map(hedge);
  return said.length && said.every(Boolean) ? said[0] : null;
}
const owned = (name) => `${name}${name.endsWith("s") ? "'" : "'s"}`;

/** For an entry left out of the count because what was said does not say it happened: the quote, and why in one line. */
export function leftOut(graph, n) {
  if (n.standing !== "possible") return null;
  for (const f of graph.findings) {
    const kind = f.subject === n.id && f.kind === "effect" && f.status !== "unaffected" && !f.verification?.failed && hedged(f);
    if (!kind) continue;
    const e = f.evidence?.find((x) => x?.quote) || {};
    const speaker = f.object && f.object !== graph.origin ? graph.nodes.find((x) => x.id === f.object)?.name : null;
    const by = speaker || e.publisher || "The source";
    return { quote: quotesOf(f)[0], url: e.url, publisher: e.publisher, publishedAt: e.publishedAt, why: kind === "assumption" ? `An assumption in ${owned(by)} own estimate` : `${by} says the effect is still uncertain` };
  }
  return null;
}
// A notice's sentence that does not say it happened is not written up as naming someone "among those affected".
const reword = (f) => {
  const kind = f.kind === "effect" && hedged(f);
  if (!kind) return f;
  const statement = f.statement.replace(/ names (.+?) among those affected: /, ` mentions $1 in ${kind === "assumption" ? "an assumption" : "an uncertain statement"}: `);
  return statement === f.statement ? f : { ...f, statement };
};

export function applyStanding({ nodes, links, findings = [] }) {
  const origin = nodes.find((n) => n.depth === 0);
  if (!origin) return { nodes, links };
  const counts = (n) => n.id !== origin.id && (n.kind === "organisation" || n.kind === "sector");
  const money = new Set(nodes.flatMap((n) => (n.money || []).filter((m) => m.low != null).map((m) => m.findingId)));
  // Being named as where shoppers may go is not being hit: such a company counts once a figure is published for it, or
  // once it confirms an effect itself.
  const onlyNamed = new Set(nodes.filter((n) => beneficiary(n) && !(n.money || []).some((m) => m.low != null)).map((n) => n.id));
  // Evidence of an effect: an effect a source states, or a published figure. A failed quote check is neither.
  const ties = new Map();
  for (const f of findings) {
    if (f.verification?.failed || f.status === "unaffected" || hedged(f)) continue;
    if (onlyNamed.has(f.subject) && f.status !== "confirmed") continue;
    if (f.kind !== "effect" && !(f.kind === "demand" && (f.amount?.low != null || money.has(f.id)))) continue;
    if (!ties.has(f.subject)) ties.set(f.subject, []);
    ties.get(f.subject).push(f.object || origin.id);
  }
  const order = new Map([[origin.id, 0]]);
  for (let step = 1, grew = true; grew; step++) {
    grew = false;
    for (const n of nodes)
      if (!order.has(n.id) && counts(n) && (ties.get(n.id) || []).some((from) => order.get(from) === step - 1)) {
        order.set(n.id, step);
        grew = true;
      }
  }
  const steps = recomputeDepths(nodes, links.filter((l) => l.kind !== "infrastructure"));
  const out = nodes.map((n) => {
    const { standing, linkSteps, ...rest } = n;
    if (n.id === origin.id) return { ...rest, standing: "consequence" };
    if (regulator(n)) return { ...rest, depth: null, linkSteps: steps.get(n.id) ?? null };
    if (!counts(n)) return rest;
    if (order.has(n.id)) return { ...rest, standing: "consequence", depth: order.get(n.id) };
    return { ...rest, standing: "possible", depth: null, linkSteps: steps.get(n.id) ?? null };
  });
  const byId = new Map(out.map((n) => [n.id, n]));
  return {
    nodes: out,
    links: links.map((l) => {
      if (l.kind === "infrastructure") return l;
      const ends = [byId.get(l.from), byId.get(l.to)];
      const possible = ends.some((n) => n?.standing === "possible");
      return { ...l, standing: possible ? "possible" : "consequence", depth: possible ? null : Math.max(...ends.map((n) => n?.depth ?? 0)) };
    }),
  };
}

// Trading words that can follow a company's name without making it another company: "Drakes Supermarkets" is Drakes.
// The two are joined only when the same map also names the shorter one.
const TRADING = / (supermarkets?|beverages|stores)$/;
const union = (...lists) => [...new Set(lists.flatMap((l) => l || []))];

export function mergeTwins(graph) {
  const ids = new Set(graph.nodes.filter((n) => n.kind === "organisation").map((n) => n.id));
  const into = new Map([...ids].filter((id) => TRADING.test(id) && ids.has(id.replace(TRADING, ""))).map((id) => [id, id.replace(TRADING, "")]));
  if (!into.size) return graph;
  const to = (id) => into.get(id) || id;
  const byId = new Map(graph.nodes.filter((n) => !into.has(n.id)).map((n) => [n.id, { ...n }]));
  for (const twin of graph.nodes.filter((n) => into.has(n.id))) {
    const n = byId.get(into.get(twin.id));
    for (const [key, value] of Object.entries(twin)) if (n[key] == null) n[key] = value;
    n.status = strongest(n.status, twin.status);
    n.money = [...(n.money || []), ...(twin.money || [])];
    for (const key of ["tags", "open", "questionIds"]) n[key] = union(n[key], twin[key]);
    n.timeline = [...(n.timeline || []), ...(twin.timeline || [])].sort((a, b) => String(a.at).localeCompare(String(b.at)));
    n.firstSeen = [n.firstSeen, twin.firstSeen].filter(Boolean).sort()[0] || null;
  }
  // Only the links of a joined company can now repeat one another.
  const joined = new Set(into.values());
  const seen = new Map();
  const links = [];
  for (const l of graph.links) {
    const link = { ...l, from: to(l.from), to: to(l.to) };
    if (link.from === link.to) continue;
    const key = joined.has(link.from) || joined.has(link.to) ? [link.kind, link.from, link.to].join("|") : null;
    const had = key && seen.get(key);
    if (had) {
      had.evidence = [...(had.evidence || []), ...(link.evidence || [])];
      had.findingIds = union(had.findingIds, link.findingIds);
      had.status = strongest(had.status, link.status);
      continue;
    }
    if (key) seen.set(key, link);
    links.push(link);
  }
  return {
    ...graph,
    nodes: [...byId.values()],
    links,
    findings: graph.findings.map((f) => ({ ...f, subject: to(f.subject), object: to(f.object) })),
    questions: (graph.questions || []).map((q) => (into.has(q.about) ? { ...q, about: to(q.about) } : q)),
  };
}

// The shares of a business held by a listed parent are the parent's.
const PARENT_SHARES = { WES: "Wesfarmers" };
// "Woolworths Group" is Woolworths to a customer. "Group" stays where one word would not be left without it.
const shortName = (name) => name.replace(/ (Limited|Ltd)\.?$/i, "").replace(/^(\S+) (Group|Holdings)$/i, "$1");

/** "WOW shareholders" means nothing to a customer, so a share price carries its company's name: "Woolworths shareholders". */
export function companyNames(graph) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const nodes = graph.nodes.map((n) => {
    if (n.kind !== "market" || !/^[A-Z0-9]{2,6} shareholders$/.test(n.name)) return n;
    const owner = byId.get(graph.links.find((l) => l.kind === "market" && l.to === n.id)?.from);
    const company = PARENT_SHARES[n.name.split(" ")[0]] || (owner && shortName(owner.name));
    return company ? { ...n, name: `${company} shareholders` } : n;
  });
  return { ...graph, nodes };
}

// Errors come from other people's services, and some hand back their own raw answer: JSON, project ids, stack text.
// None of that is shown. Words that are already plain are kept; anything else becomes one short sentence.
export const AI_ERROR = /litellm|vertex_?ai|\b(?:openai|anthropic|gemini|bedrock|azure|groq|mistral|openrouter|deepseek|cohere|together_?ai)_?(?:exception|error)\b/i;
const RAW_ERROR = [
  /[{}[\]<>\\\r\n\t`]/, // JSON, markup or several lines
  /\b(?:[Tt]raceback|[Ss]tack ?trace)\b|[a-z](?:Error|Exception)\b|\bat .+:\d+:\d+|\.(?:[cm]?js|ts|py):\d+/, // stack text
  /https?:\/\/|\S@\S+\.\w/, // addresses
  /\bprojects?\/|\b(?:project|account|tenant|subscription|organi[sz]ation|customer|billing)(?:[ _-](?:id|number))?\b[\s:=#'"]*(?=[\w-]*[\d-])[a-z0-9_][\w-]{3,}/i,
  /\b(?:sk|key|tok|tgk|anjoman|org|proj|acct|req)[-_][a-z0-9_-]{6,}/i, // keys and ids
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-|\b0x[0-9a-f]{12,}|\b\d{8,}\b|[a-z0-9+/_-]{32,}/i,
];
const rawError = (s) => AI_ERROR.test(s) || RAW_ERROR.some((r) => r.test(s));

export function plainError(text, status = 0) {
  const s = String(text ?? "").trim();
  // Our own opening words are kept, and only what the other side said after them is judged.
  const told = /^((?:Refused by Telegraph|Telegraph could not answer) \(HTTP (\d{3})\)|Source unavailable|Not checked): ([\s\S]*)$/.exec(s);
  const [lead, code, said] = told ? [told[1], Number(told[2]) || 0, told[3]] : ["", 0, s];
  if (!rawError(said)) return s;
  const seen = code || Number(status) || Number(/\bHTTP[ /]?([45]\d\d)\b/i.exec(said)?.[1]) || 0;
  const http = seen >= 400 ? ` (HTTP ${seen})` : "";
  const skipped = lead === "Not checked" ? "Not checked: " : "";
  // Only an error that shows it came from the service's own AI provider is put down to that provider.
  if (AI_ERROR.test(said)) return `${skipped}${/time[d ]? ?out|APIConnectionError|connection error/i.test(said) ? "Its own AI provider did not answer" : "Its own AI provider refused the request"}${http}`;
  if (skipped) return `${skipped}the provider returned an error${http}`;
  if (lead) return code ? lead : `${lead}${http}`;
  return `The provider returned an error${http}`;
}

/** The errors inside a map saved by an earlier run, made plain as it is read. Nothing is rewritten in storage. */
export function plainSaved({ calls, questions, findings }) {
  const status = new Map((calls || []).map((c) => [c.id, c.httpStatus]));
  const call = (c) => {
    if (!c?.error && !c?.fallbackReason) return c;
    return {
      ...c,
      ...(c.error ? { error: plainError(c.error, c.httpStatus) } : {}),
      ...(c.fallbackReason ? { fallbackReason: plainError(c.fallbackReason) } : {}),
      ...(c.ok === false ? { warnings: null, fulfillment: null } : {}),
    };
  };
  // A question's answer is usually what a source said. It is an error only where the question did not get one.
  const question = (q) => {
    const failed = q.status === "failed" || q.status === "not-checked";
    if (!q.answer || !(failed || AI_ERROR.test(q.answer))) return q;
    return { ...q, answer: plainError(q.answer, (q.callIds || []).map((id) => status.get(id)).find((x) => x >= 400)) };
  };
  const finding = (f) => (f.verification?.status === "not-checked" && f.verification.result ? { ...f, verification: { ...f.verification, result: plainError(f.verification.result) } } : f);
  return { ...(calls ? { calls: calls.map(call) } : {}), ...(questions ? { questions: questions.map(question) } : {}), findings: findings.map(finding) };
}

/** A map under the present rules, whenever it was saved: one entry per company, standings and counts from its findings.
 * Asks no miner. */
export function settle(graph) {
  if (!graph?.nodes || !graph.findings) return graph;
  const joined = mergeTwins(graph);
  // Stored "part of" component findings: re-read their amount against their own label (an old read may have kept
  // the group total), and lift the component out of node money so it is never added to the total it belongs to.
  const components = new Set();
  const findings = joined.findings.map((f) => {
    if (f.kind !== "demand" || !/\bpart of\b/i.test(f.statement || "")) return reword(f);
    components.add(f.id);
    return { ...reword(f), amount: f.verification?.failed ? null : spendingAmount(f.statement, (f.evidence || []).find((e) => e?.quote)?.quote, f.amount), component: true };
  });
  const nodes = joined.nodes.map((n) => ((n.money || []).some((m) => components.has(m.findingId)) ? { ...n, money: n.money.filter((m) => !components.has(m.findingId)) } : n));
  const plain = plainSaved({ calls: joined.calls, questions: joined.questions, findings });
  const merged = { ...joined, ...plain, nodes };
  const seen = applyStanding(merged);
  return companyNames({ ...merged, ...seen, stats: { ...graph.stats, ...stats({ ...seen, findings: merged.findings }) } });
}

/** Investor reaction in two groups: the company hit, the affected and the named beneficiaries; then companies that are
 * only possible exposure, where nothing links the price to the hack. */
export function marketGroups(graph) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const shown = [],
    aside = [];
  for (const m of graph.nodes.filter((n) => n.kind === "market" && n.market)) {
    const owner = byId.get(graph.links.find((l) => l.kind === "market" && l.to === m.id)?.from);
    (owner && owner.standing === "possible" && !beneficiary(owner) ? aside : shown).push(m);
  }
  return { shown, aside };
}

/** The days a published amount covers, such as "8 to 13 December", when the map's own statement of that amount says so. Null when it does not. */
export function periodOf(graph, n, m) {
  const days = (t) => /\b\d{1,2}(?: [A-Z][a-z]+)? to \d{1,2} [A-Z][a-z]+\b/.exec(t || "")?.[0] || null;
  const said = (graph.findings || []).filter((f) => f.kind === "demand" && f.subject === n.id && f.amount && f.amount.low === m.low && f.amount.high === m.high);
  return days(m.measure) || said.map((f) => days(f.statement)).find(Boolean) || null;
}
/** The report that names a company as one that may gain, or null. */
export const namedBy = (graph, n) => (graph.findings || []).filter((f) => f.kind === "demand" && f.subject === n.id).flatMap((f) => f.evidence || []).find((e) => /^https:\/\//.test(e.url || "")) || null;
/** The company whose shares a market point follows. */
export const ownerOf = (graph, market) => graph.nodes.find((n) => n.id === graph.links.find((l) => l.kind === "market" && l.to === market.id)?.from) || null;

/** Shortest chain of links from the origin to a node, for "how does this reach me". */
export function pathTo(graph, target) {
  const origin = graph.nodes.find((n) => n.depth === 0)?.id;
  if (!origin || origin === target) return [];
  const prev = new Map([[origin, null]]);
  const queue = [origin];
  while (queue.length) {
    const id = queue.shift();
    for (const l of graph.links) {
      const next = l.from === id ? l.to : l.to === id ? l.from : null;
      if (next && !prev.has(next)) {
        prev.set(next, l);
        if (next === target) queue.length = 0;
        else queue.push(next);
      }
    }
  }
  if (!prev.has(target)) return null;
  const chain = [];
  for (let id = target; prev.get(id); ) {
    const l = prev.get(id);
    chain.unshift(l);
    id = l.from === id ? l.to : l.from;
  }
  return chain;
}

// A verified quote is one a second miner re-read on the page it cites. A share price compared with a second price
// source is a different check and is counted on its own.
// A page not read, or a quote not found on it, never counts.
const reread = (f) => {
  const quoted = (f.evidence || []).filter((e) => e?.quote);
  return quoted.length > 0 && !f.verification?.failed && quoted.every((e) => e.reread?.result === "re-read and matched");
};
export const quoteCounts = (findings = []) => ({
  verifiedQuotes: findings.filter((f) => f.kind !== "market" && ((f.verification?.matched && !f.verification.sameReader && /^Independent read/.test(f.verification.method || "")) || reread(f))).length,
  priceCrossChecks: findings.filter((f) => f.kind === "market" && f.verification?.matched && f.verification.independent).length,
});

// Raised when the counting rules change, so that counts saved under older rules are made again.
export const RULES = 3;

export function stats({ nodes, links, findings = [] }) {
  const count = (fn) => nodes.filter(fn).length;
  const money = nodes.flatMap((n) => n.money || []);
  return {
    ...quoteCounts(findings),
    rules: RULES,
    nodes: nodes.length,
    links: links.length,
    organisations: count((n) => n.kind === "organisation"),
    affected: count((n) => n.standing === "consequence" && n.depth > 0),
    possible: count((n) => n.standing === "possible"),
    sectors: count((n) => n.kind === "sector"),
    providers: count((n) => n.kind === "provider"),
    // Order belongs to consequences. A map without standings (a simulation) counts every node.
    depth: Math.max(0, ...(nodes.some((n) => n.standing) ? nodes.filter((n) => n.standing === "consequence") : nodes).map((n) => n.depth || 0)),
    confirmed: count((n) => n.status === "confirmed"),
    estimated: count((n) => n.status === "estimated"),
    stated: count((n) => n.status === "stated"),
    reported: count((n) => n.status === "reported"),
    documented: count((n) => n.status === "documented"),
    observed: count((n) => n.status === "observed"),
    simulated: count((n) => n.status === "simulated"),
    quantified: money.length,
    findings: findings.length,
    regions: [...new Set(nodes.map((n) => n.place?.region).filter(Boolean))].sort(),
    industries: [...new Set(nodes.map((n) => n.industry).filter(Boolean))].length,
    countries: [...new Set(nodes.map((n) => n.place?.country).filter(Boolean))].length,
  };
}

/** What changed between two versions of the same cascade. */
export function diff(prev, next) {
  if (!prev) return { first: true, addedNodes: next.nodes.map((n) => n.id), statusChanges: [], addedLinks: [], newFindings: [] };
  const before = new Map(prev.nodes.map((n) => [n.id, n]));
  const after = new Map(next.nodes.map((n) => [n.id, n]));
  const links = new Set(prev.links.map((l) => l.id));
  const seen = new Set(prev.findings.map((f) => f.key));
  return {
    first: false,
    from: prev.version,
    to: next.version,
    addedNodes: [...after.keys()].filter((id) => !before.has(id)),
    removedNodes: [...before.keys()].filter((id) => !after.has(id)),
    statusChanges: [...after.values()]
      .filter((n) => before.has(n.id) && before.get(n.id).status !== n.status)
      .map((n) => ({ id: n.id, name: n.name, from: before.get(n.id).status, to: n.status })),
    addedLinks: next.links.filter((l) => !links.has(l.id)).map((l) => l.id),
    newFindings: next.findings.filter((f) => !seen.has(f.key)).map((f) => ({ id: f.id, statement: f.statement, status: f.status })),
  };
}

const sourcesOf = (f) => {
  const seen = new Map();
  for (const e of f.evidence || []) {
    if (!e?.url && !e?.publisher && !e?.quote) continue;
    const url = /^https:\/\//.test(e.url || "") ? e.url : null;
    const key = url || `${e.publisher}|${e.quote}`;
    if (!seen.has(key)) seen.set(key, { url, publisher: e.publisher || null, publishedAt: e.publishedAt || null, quote: e.quote ? String(e.quote).slice(0, 240) : null });
  }
  return [...seen.values()].slice(0, 3);
};

/**
 * What a run that was not saved found, set against the saved map. Nothing is stored. An entry the run does not hold is
 * only one it did not confirm, never one that is no longer affected. `finished: false` is a run whose end never
 * arrived: its amounts and prices are not all in, so those are not compared. Null when no source answered.
 */
export function runFindings(saved, run, { reason = null, finished = true } = {}) {
  if (!saved?.nodes || !run?.nodes) return null;
  // The same calls the guard counts: extras and earlier answers say nothing about how this run went.
  const calls = (run.calls || []).filter((c) => !c.optional && !c.reused);
  const answered = calls.filter((c) => c.ok).length;
  if (!answered && (calls.length || !finished)) return null;
  const rank = (status) => STATUS[status]?.rank ?? 9;
  const change = diff({ ...saved, findings: saved.findings || [] }, { ...run, links: run.links || [], findings: run.findings || [] });
  const origin = saved.nodes.find((n) => n.depth === 0)?.id;
  const now = new Map(run.nodes.map((n) => [n.id, n]));
  const added = new Set(change.addedNodes);
  const fresh = new Set(change.newFindings.map((f) => f.id));
  const entry = (n) => ({ id: n.id, name: n.name, status: n.status });
  const notConfirmed = saved.nodes.flatMap((n) => {
    const m = now.get(n.id);
    if (!m) return n.id === origin ? [] : [{ ...entry(n), lacks: ["entry"] }];
    const lacks = [
      rank(m.status) > rank(n.status) && "status",
      finished && (m.money?.length || 0) < (n.money?.length || 0) && "amount",
      finished && n.market && !m.market && "share price move",
      finished && n.price && !m.price && "share price",
    ].filter(Boolean);
    return lacks.length ? [{ ...entry(n), lacks, ...(lacks.includes("status") ? { seen: m.status } : {}) }] : [];
  });
  const short = new Set(notConfirmed.map((n) => n.id));
  return {
    finished,
    reason,
    checks: { answered, failed: calls.length - answered, total: calls.length, notReached: finished ? run.stats?.deferred || 0 : 0 },
    newOrganisations: run.nodes.filter((n) => added.has(n.id) && n.kind === "organisation").map(entry),
    // A weaker status is not a change the run can vouch for: it is listed as not confirmed.
    statusChanges: change.statusChanges.filter((c) => rank(c.to) <= rank(c.from)),
    newFindings: (run.findings || []).filter((f) => fresh.has(f.id)).map((f) => ({ statement: f.statement, status: f.status, sources: sourcesOf(f), method: f.verification?.method || null })),
    confirmed: saved.nodes.filter((n) => n.id !== origin && now.has(n.id) && !short.has(n.id)).map(entry),
    notConfirmed,
  };
}

export const foundNothingNew = (found) => !found.newOrganisations.length && !found.statusChanges.length && !found.newFindings.length;

/** The first line: how many checks answered, and why the saved map stands. */
export function runHeadline({ finished, reason, checks }) {
  const { answered, failed, total, notReached } = checks;
  const first = `${answered} of ${total} ${total === 1 ? "check" : "checks"} answered.`;
  const went = [failed ? `${failed} failed` : "", notReached ? `${notReached} ${notReached === 1 ? "question was" : "questions were"} not reached` : ""].filter(Boolean).join(" and ");
  if (!finished) return `${first}${went ? ` ${went}.` : ""} The run stopped before it finished, so the saved map was not replaced. This is what had arrived.`;
  // A map is kept for another reason than a failed or missed check only rarely, and then that reason is said.
  const other = reason && !reason.startsWith("The run was incomplete") ? reason : null;
  const kept = !other
    ? went ? `${went}, so the saved map was not replaced.` : "The saved map was not replaced."
    : `${went ? `${went}. ` : ""}${other.includes("replaced") ? other : `${other.replace(/\.$/, "")}, so the saved map was not replaced.`}`;
  return `${first} ${kept} This is what the run found.`;
}

export function runNote({ finished, checks }) {
  const what = !finished ? "Unfinished run." : checks.failed || checks.notReached ? "From an incomplete run." : "From a run that was not saved.";
  return `${what} Seen only in this visit and not saved. "Not confirmed in this run" does not mean no longer affected.`;
}

/** The same findings, short enough to hand to another program. */
export function runSummary(found) {
  const names = (list) => list.map((n) => n.name);
  return {
    says: runHeadline(found),
    note: runNote(found),
    checks: found.checks,
    nothingNew: foundNothingNew(found),
    newOrganisations: names(found.newOrganisations),
    changedStatuses: found.statusChanges.map((c) => ({ name: c.name, from: c.from, to: c.to })),
    newFindings: found.newFindings.slice(0, 12).map((f) => ({ statement: f.statement, status: f.status, sources: f.sources.map((s) => s.url || s.publisher).filter(Boolean) })),
    ...(found.newFindings.length > 12 ? { moreNewFindings: found.newFindings.length - 12 } : {}),
    confirmedAgain: names(found.confirmed),
    notConfirmedInThisRun: names(found.notConfirmed),
  };
}

export const isMaterial = (d) =>
  !!d && (d.first || d.addedNodes.length || d.statusChanges.length || d.newFindings.some((f) => f.status !== "reported"));

export const audM = (v) =>
  v == null ? "Not quantified" : v >= 1000 ? `$${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}B` : `$${v >= 100 ? Math.round(v) : Number(v.toFixed(1))}M`;
export const range = (m) => (m.low === m.high ? audM(m.low) : `${audM(m.low)} to ${audM(m.high)}`);

/** The amount a "part of" component finding actually measures. When a measure is a component ("the part of group
 * sales lost that was in X"), the first figure in the quote is usually the whole, not the part: pick the figure
 * tied to the component's own label, or nothing rather than the total. AUD millions, or null. */
export function spendingAmount(measure, quote, amount) {
  if (!amount || !/\bpart of\b/i.test(measure || "") || (String(quote).match(/\$\s*\d/g) || []).length < 2) return amount;
  // A component must be tied to its own explicit label, not the first total.
  const label = /\b(?:in|for)\s+([^.,;:]+)\.?$/i.exec(measure)?.[1]?.trim().toLowerCase();
  if (!label) return null;
  const matches = [...String(quote).matchAll(/(?:^|[\s,(])(?:A|AU)?\$\s*(\d+(?:\.\d+)?)\s*(million|billion|m|bn)\s+(?:in|for)\s+([^.,;$()]+)/gi)].filter((m) => m[3].trim().toLowerCase() === label);
  if (matches.length !== 1) return null;
  const value = Number(matches[0][1]) * (/^b/i.test(matches[0][2]) ? 1000 : 1);
  return Number.isFinite(value) ? { ...amount, low: value, high: value } : null;
}

/** The most times a day one visitor may have their own situation asked about. The server holds to it and the page says it. */
export const VISITOR_SITUATIONS = 6;
