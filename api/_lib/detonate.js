// SPDX-License-Identifier: Apache-2.0
// Detonate: a labelled simulation of a hypothetical disruption. Dependants come from evidence (documented links or
// public DNS read through Telegraph miners). Timing comes from what was observed in real cascades: how many days
// after the first notice each kind of dependant disclosed an effect. Scenarios change those assumptions, which
// are listed with every result. Nothing here is written back to the incident record or the forecast scores.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ask } from "./telegraph.js";
import { MINERS, readContracts, readDependencies, readOutage, readObligations, readPort, keyOf } from "./capabilities.js";
import { GRID_REGIONS, GRID_NAMES, statesIn, regionPlace, statePlace, OBSERVED_LOSS } from "./grid.js";
import { placeOf } from "./places.js";
import { stateOf } from "./cascade.js";
import { COMPANIES, core, company, listed } from "./entities.js";
import { termsFor, NOTHING_OWED } from "./terms.js";
import { organisations, addNode, addLink } from "./organisations.js";

const DIR = path.join(process.cwd(), "public", "data", "cascades");
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);
const plain = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function loadCascades() {
  try {
    return readdirSync(DIR)
      .filter((f) => f.endsWith(".json") && f !== "index.json")
      .map((f) => JSON.parse(readFileSync(path.join(DIR, f), "utf8")));
  } catch {
    return [];
  }
}

/** Days from the first notice to each confirmed dependant's first disclosure, by relationship. */
export function referenceLags(cascades = loadCascades()) {
  const rows = [];
  for (const g of cascades) {
    const start = g.seed?.start;
    if (!start) continue;
    for (const n of g.nodes) {
      if (n.depth !== 1 || n.kind !== "organisation") continue;
      const first = (n.timeline || []).find((t) => ["confirmed", "estimated", "stated"].includes(t.status) && t.at >= start);
      if (!first) continue;
      const touching = g.links.filter((l) => (l.to === n.id || l.from === n.id) && l.kind !== "infrastructure" && l.kind !== "market");
      const link = touching.find((l) => l.direction) || touching.find((l) => l.kind === "demand") || touching[0];
      const role =
        link?.kind === "demand"
          ? "competitor"
          : link?.direction === "downstream"
            ? "relies on it"
            : link?.direction === "upstream"
              ? "sells to it"
              : "customer of a supplier";
      const lag = days(start, first.at);
      if (lag >= 0 && lag <= 60)
        rows.push({ incident: g.seed.name, organisation: n.name, role, lagDays: lag, at: first.at, findingId: first.findingId });
    }
  }
  const by = {};
  for (const r of rows) (by[r.role] ||= []).push(r);
  const summary = Object.fromEntries(
    Object.entries(by).map(([role, list]) => {
      const lags = list.map((x) => x.lagDays).sort((a, b) => a - b);
      return [role, { min: lags[0], median: lags[Math.floor(lags.length / 2)], max: lags.at(-1), n: lags.length, cases: list }];
    }),
  );
  return { rows, summary };
}

export const SCENARIOS = {
  best: { label: "Best case", speed: 1.5, maxOrder: 1, unknownExposed: false, note: "Only those who rely on it directly are hit, and they feel it later than in past cases: 1.5 times the usual delay." },
  baseline: { label: "Baseline", speed: 1, maxOrder: 2, unknownExposed: false, note: "Those who rely on it are hit after the usual delay in past cases, and so are those who rely on them." },
  worst: { label: "Worst case", speed: 0.5, maxOrder: 3, unknownExposed: true, note: "It spreads in half the usual delay and reaches up to three steps away." },
};
// At a port the terminals stop first. Which industries follow is named by a provider, and how surely is not known.
export const PORT_RULES = {
  best: "Only the companies that run the terminals are hit.",
  baseline: "The companies that run the terminals are hit. Industries that use the port are shown but not counted.",
  worst: "The companies that run the terminals are hit, and the industries that use the port are counted too.",
};
// A provider outage has no lag to apply: the scenarios differ in which reliance is counted.
export const PROVIDER_RULES = {
  best: "Counts only organisations with a service that relies on it completely.",
  baseline: "Counts every organisation that public internet records show using it. Those who rely on them are shown but not counted.",
  worst: "Also counts organisations where nobody can tell whether they rely on it, and those who rely on the ones that are hit.",
};
export const ruleFor = (t, key) => (t.kind === "provider" ? PROVIDER_RULES : t.gridRegion ? GRID_SCENARIOS : t.port ? PORT_RULES : null)?.[key] || SCENARIOS[key].note;
const HORIZON = { 24: 1, 168: 7, 720: 30 };

/** What one scenario came to, so that two with the same count can be told apart. */
function outcome(g, key, t) {
  const hit = g.nodes.filter((n) => n.depth > 0 && n.status === "simulated");
  const days = hit.map((n) => n.exposedFromDay).filter(Boolean);
  return {
    scenario: key,
    label: SCENARIOS[key].label,
    exposed: hit.length,
    names: hit.map((n) => n.name),
    firstDay: days.length ? Math.min(...days) : null,
    lastDay: days.length ? Math.max(...days) : null,
    depth: Math.max(0, ...hit.map((n) => n.depth || 0)),
    rule: ruleFor(t, key),
  };
}

// Targets with evidence. Providers come from DNS observations in the cascades; organisations from documented links.
export function targets(cascades = loadCascades()) {
  const providers = new Map();
  for (const g of cascades)
    for (const l of g.links.filter((x) => x.kind === "infrastructure" && x.status === "observed")) {
      const p = g.nodes.find((n) => n.id === l.to);
      const o = g.nodes.find((n) => n.id === l.from);
      if (!p || !o?.domain) continue;
      // A company does not count as a customer of itself: Microsoft failing is not news for Microsoft.
      if (plain(o.name) === plain(p.name)) continue;
      const v = providers.get(p.name) || { id: "provider:" + plain(p.name).replace(/ /g, "-"), name: p.name, kind: "provider", domains: new Map(), regions: new Set() };
      v.domains.set(o.domain, o.name);
      for (const r of l.regions || []) v.regions.add(r);
      providers.set(p.name, v);
    }
  const list = [...providers.values()]
    .filter((p) => p.domains.size >= 2)
    .map((p) => ({ ...p, domains: [...p.domains].map(([domain, name]) => ({ domain, name })), regions: [...p.regions] }))
    .sort((a, b) => b.domains.length - a.domains.length);
  const aws = list.find((p) => /^amazon/i.test(p.name));
  return [
    ...(aws ? [{ ...aws, id: "provider:aws-sydney", name: "AWS Sydney (ap-southeast-2)", provider: aws.name, region: "ap-southeast-2" }] : []),
    ...list.filter((p) => p !== aws || true).slice(0, 8),
    ...["Telstra", "Australia Post", "Microsoft", "Google Cloud", "Woolworths Group", "Bunnings"].map((name) => ({ id: keyOf(name), name, kind: "organisation" })),
    ...Object.keys(GRID_NAMES).map((r) => ({ id: "grid:" + r.toLowerCase(), name: `${GRID_NAMES[r]} power grid`, kind: "infrastructure", gridRegion: r, states: statesIn(r) })),
    { id: "infra:port-of-melbourne", name: "Port of Melbourne", kind: "infrastructure", port: "Melbourne", region: "VIC", evidence: true },
  ];
}

const status = (exposedAt, horizon) => (exposedAt <= horizon ? "simulated" : "unknown");

/** A power grid run with no contract asks no miner, so it needs no spending allowance and takes none. */
export function asksNoMiner({ target, contract } = {}) {
  if (typeof target !== "string" || (contract && typeof contract === "string")) return false;
  return Boolean(targets().find((x) => x.id === target || plain(x.name) === plain(target))?.gridRegion);
}

export const STATE_CODES = ["NSW", "VIC", "QLD", "SA", "WA", "TAS", "NT", "ACT"];

// Real organisations that people will type and ASX does not list.
const UNLISTED = [
  "Optus", "Vodafone", "NBN", "NBN Co", "Atlassian", "Canva", "Amazon", "AWS", "Google", "Apple", "Meta", "Microsoft", "Oracle", "Cloudflare", "CrowdStrike", "Okta", "Snowflake", "Akamai", "Fastly", "Cisco", "Fortinet",
  "Shopify", "PayPal", "Stripe", "Visa", "Mastercard", "Zoom", "Slack", "GitHub", "Uber", "DoorDash", "Netflix", "Spotify", "Tesla", "Accenture", "Deloitte", "KPMG", "PwC", "EY", "Ticketmaster",
  "Aldi", "Costco", "IKEA", "David Jones", "Toll", "Linfox", "DHL", "FedEx", "UPS", "StarTrack", "Bupa", "HCF", "Ausgrid", "Essential Energy", "Endeavour Energy", "Sydney Water", "Foxtel",
  "Service NSW", "Services Australia", "Centrelink", "Medicare", "myGov", "Australian Taxation Office", "Reserve Bank of Australia", "Transport for NSW",
];
// A first word that is also an ordinary one does not name a company on its own.
const ORDINARY = new Set("air bank best big black blue clean cloud company data digital energy first food gold green health home life media metals money new one power red silver smart solar star super water white".split(" "));
const REGISTERED = /[\s,]+(pty\.?\s*ltd|pty\.?\s*limited|limited|ltd|inc|llc|plc|gmbh)\.?$/i;
const MASHED = /asdf|sdfg|dfgh|fghj|hjkl|qwer|zxcv|([a-z])\1\1\1|[bcdfghjklmnpqrstvwxz]{6}/i;

/** Whether typed words name an organisation Cascade has reason to think is real. Asks nobody. */
export function knownCompany(typed, cascades = loadCascades()) {
  const text = String(typed || "").trim();
  if (!/[a-z0-9]/i.test(text) || text.length > 80) return false;
  if (/^[A-Z0-9]{3}$/.test(text) && company(text)) return true;
  const c = core(text);
  if (!c) return false;
  if (listed(text) || COMPANIES.some((x) => x.core === c)) return true;
  const starts = COMPANIES.filter((x) => x.core.startsWith(`${c} `));
  if (starts.length === 1 && !ORDINARY.has(c)) return true;
  const named = [...UNLISTED, ...cascades.flatMap((g) => g.nodes.filter((n) => n.kind === "organisation").map((n) => n.name))];
  if (named.some((n) => core(n) === c || n.toLowerCase() === text.toLowerCase())) return true;
  // A private business not on any list: its registered name, with the ending that says it is one.
  const rest = text.replace(REGISTERED, "");
  return rest !== text && !/^pty\.?$/i.test(rest) && /[a-z]{2}/i.test(rest) && /[aeiouy]/i.test(rest) && !MASHED.test(rest);
}

/** Why a simulation is refused before anybody is asked or anything is paid for, or null. */
export function refusal({ target, states = [] } = {}) {
  const wrong = (Array.isArray(states) ? states : []).filter((s) => !STATE_CODES.includes(String(s).toUpperCase()));
  if (wrong.length) return `Unknown state code: ${wrong.map((s) => JSON.stringify(String(s).slice(0, 20))).join(", ")}. Use ${STATE_CODES.join(", ")}.`;
  const cascades = loadCascades();
  if (typeof target === "string" && (targets(cascades).some((x) => x.id === target || plain(x.name) === plain(target)) || knownCompany(target, cascades))) return null;
  const said = String(target || "").trim().slice(0, 60);
  return `${said ? `Cascade does not know a company called "${said}"` : "No company was named"}, so nothing was run or paid for. Type its name as ASX lists it, or a private company's registered name ending in Pty Ltd, or pick a target from GET /api/detonate.`;
}

export async function detonate({ target, durationHours = 168, scenario = "baseline", contract = "", states = [], backupHours = 0, env = process.env } = {}) {
  const horizon = HORIZON[durationHours];
  const sc = SCENARIOS[scenario];
  if (!horizon || !sc) throw Error("durationHours must be 24, 168 or 720 and scenario best, baseline or worst");
  const why = refusal({ target, states });
  if (why) throw Error(why);
  const cascades = loadCascades();
  const all = targets(cascades);
  const t = all.find((x) => x.id === target || plain(x.name) === plain(target)) || { id: keyOf(target), name: String(target).trim().slice(0, 80), kind: "organisation", custom: true };
  const lags = referenceLags(cascades);
  // The three scenarios read the same miner answers, each asked once.
  const answers = new Map();
  const askOnce = (miner, payload, options) => {
    const key = miner.id + JSON.stringify(payload);
    if (!answers.has(key)) answers.set(key, ask(miner, payload, options));
    return answers.get(key);
  };
  const shared = { who: organisations(cascades), t, horizon, cascades, lags, durationHours, contract, states, backupHours, env, ask: askOnce };
  const graph = await simulate(scenario, shared);
  const all3 = [];
  for (const key of Object.keys(SCENARIOS)) all3.push(outcome(key === scenario ? graph : await simulate(key, shared), key, t));
  graph.compare = all3;
  return graph;
}

async function simulate(scenario, { who, t, horizon, cascades, lags, durationHours, contract, states, backupHours, env, ask }) {
  const sc = SCENARIOS[scenario];
  const graph = {
    schema: "cascade/1",
    simulation: true,
    label: "Simulation",
    target: { id: t.id, name: t.name, kind: t.kind },
    durationHours,
    horizonDays: horizon,
    // A provider's dependants come from public DNS, which says who relies on it and not for how long they could cope,
    // so length does not change who is exposed. It does change what a published agreement owes (`terms`).
    durationMatters: t.kind !== "provider",
    scenario,
    scenarioLabel: sc.label,
    origin: "sim:" + t.id,
    nodes: [],
    links: [],
    findings: [],
    questions: [],
    calls: [],
    assumptions: [ruleFor(t, scenario)],
    wouldChange: [],
    openQuestions: [],
    reference: lags.summary,
    generatedAt: new Date().toISOString(),
  };
  graph.nodes.push({ id: graph.origin, name: t.name, kind: t.kind, status: "origin", depth: 0, simulated: true });

  if (t.gridRegion) gridOutage(graph, t, { scenario, durationHours, horizon, states, backupHours });
  else if (t.kind === "infrastructure") await portOutage(graph, t, { who, horizon, sc, lags, env, ask });
  else if (t.kind === "provider") await providerOutage(graph, t, { who, horizon, sc, durationHours, cascades, env, ask });
  else await organisationOutage(graph, t, { who, horizon, sc, lags, env, ask });

  if (contract && typeof contract === "string") {
    const question =
      `${t.name} has a disruption. It could last 24 hours, 7 days or 30 days. ` +
      `Contract terms supplied by the user: ${contract.slice(0, 2000)}`;
    const r = await ask(MINERS.obligations, { question }, { question: "What is owed under the contract at each length?", env, useCache: false });
    graph.calls.push(r.provenance);
    if (r.ok) graph.contract = { ...readObligations(r.data), totals: r.data?.totals || [], callId: r.provenance.id };
  }
  // Locations: from the investigated cascades, else the reviewed headquarters list. Never guessed.
  const known = new Map();
  for (const g of cascades) for (const n of g.nodes) if (n.place && !known.has(n.id)) known.set(n.id, n.place);
  for (const n of graph.nodes) {
    if (n.place) continue;
    let p = known.get(n.id) || null;
    if (!p) {
      const q = await placeOf(n.name, { offline: true });
      if (q) p = { city: q.city, country: q.country, lat: q.lat, lon: q.lon, region: q.country === "Australia" ? stateOf(q.lat, q.lon) : null, source: q.source, basis: "Headquarters (Wikidata P159)" };
    }
    n.place = p;
  }
  const origin = graph.nodes[0];
  if (t.gridRegion) origin.place = regionPlace(t.gridRegion);
  if (t.region === "ap-southeast-2") origin.place = { city: "Sydney", country: "Australia", lat: -33.8688, lon: 151.2093, region: "NSW", basis: "AWS names ap-southeast-2 Asia Pacific (Sydney)" };
  if (t.id === "infra:port-of-melbourne") {
    origin.place ||= { city: "Melbourne", country: "Australia", lat: -37.8328, lon: 144.9183, region: "VIC", basis: "Port of Melbourne (AUMEL)" };
    for (const n of graph.nodes.slice(1)) {
      // Where a source puts it at the port, it is drawn there. With no place at all it is listed beside the map, not
      // scattered round the port, which put tenants in Bass Strait and Tasmania.
      if (n.tenant || n.stevedore) n.place = { ...origin.place, basis: n.stevedore ? "Countersign Maritime (#6596) lists it as a stevedore at this port" : "A published list names it as a tenant at this port" };
      else if (n.place?.lat == null) n.offMap = true;
    }
  }
  graph.stats = {
    nodes: graph.nodes.length,
    exposed: graph.nodes.filter((n) => n.status === "simulated").length,
    pending: graph.nodes.filter((n) => n.status === "unknown").length,
    depth: Math.max(0, ...graph.nodes.filter((n) => n.status === "simulated").map((n) => n.depth || 0)),
    calls: graph.calls.length,
  };
  return graph;
}

function relies(graph, contracts, l, who) {
  const { id, name } = who(contracts.nodes.find((n) => n.id === l.to)?.name || l.to.replace(/^org:/, ""));
  if (l.to === graph.origin || id === who(graph.target.name).id) return;
  // A published list's tenant of a wharf, dock or berth is at the port. A contract counterparty may be anywhere.
  const tenant = (l.evidence || []).some((e) => e.sourceType === "published list record" && /\b(tenant|berth|wharf|dock)\b/i.test(e.record || ""));
  addNode(graph, { id, name, kind: "organisation", depth: 1, status: "documented", relation: l.relation, ...(l.unclear ? { unclear: true } : {}), ...(tenant ? { tenant: true } : {}) });
  addLink(graph, { from: graph.origin, to: id, kind: "dependency", status: "documented", relation: `${name} ${l.relation}`, evidence: l.evidence, documented: true });
}

const contractNote = (c) =>
  `Published contracts and lists show who uses it. They are listed, and not counted as hit in any case.${c.links.some((l) => l.unclear) ? " A tenant at a wharf the list says is not used for commercial shipping is listed separately." : ""}${c.partial.map((p) => ` It gives ${p.shown} of ${p.total} ${p.what}.`).join("")}`;

// Loss of supply in a grid region. No public source lists who is supplied where, so the only dependants drawn are the
// states the user says they operate in. Everyone else stays an open question, as for the Port of Melbourne.
const GRID_SCENARIOS = {
  best: "Only part of the region loses power. Nobody can say whether your sites are in that part, so they are not counted as hit.",
  baseline: "The whole region loses power, and your sites are hit once their backup power runs out.",
  worst: "The whole region loses power and your backup does not start, so your sites are hit at once.",
};
function gridOutage(graph, t, { scenario, durationHours, horizon, states, backupHours }) {
  const wanted = [...new Set((Array.isArray(states) ? states : []).map((s) => String(s).toUpperCase()))];
  const here = wanted.filter((s) => GRID_REGIONS[s] === t.gridRegion);
  const backup = Math.min(720, Math.max(0, Number(backupHours) || 0));
  const from = scenario === "worst" ? 0 : backup;
  const exposed = scenario !== "best" && from < durationHours;
  const h = (n) => `${n} hour${n === 1 ? "" : "s"}`;
  graph.regions = t.states;
  graph.observed = OBSERVED_LOSS;
  graph.assumptions = [
    GRID_SCENARIOS[scenario],
    `The loss lasts ${h(durationHours)} without a break. That length is the one you chose, not an AEMO forecast.`,
    backup ? `Backup power: ${h(backup)} at every site, as you entered.` : "Backup power: none entered, so none is assumed.",
  ];
  for (const s of here) {
    const id = `you:${s.toLowerCase()}`;
    const relation = exposed
      ? from
        ? `If your sites here lose power, their backup runs out after ${h(from)}.`
        : backup
          ? "If your sites here lose power and the backup does not start, they are without power from the first hour."
          : "If your sites here lose power, they are without power from the first hour."
      : scenario === "best"
        ? "Only part of the region loses power. Nobody can say whether your sites are in it."
        : `Backup of ${h(backup)} covers the whole ${h(durationHours)}.`;
    const state = exposed ? "simulated" : "unknown";
    const day = exposed && from ? Math.min(horizon, Math.ceil(from / 24)) : null;
    graph.nodes.push({ id, name: `Your sites in ${s === "ACT" ? "the ACT" : s}`, kind: "organisation", place: statePlace(s), depth: 1, status: state, simulated: true, userStated: true, relation, ...(day ? { exposedFromDay: day } : {}) });
    graph.links.push({ id: `sl_${graph.links.length}`, from: graph.origin, to: id, kind: "outage", status: state, relation, documented: false, basis: "You said you operate here", ...(day ? { exposedFromDay: day } : {}) });
  }
  if (!here.length)
    graph.openQuestions.push(`Whether you would lose power: choose ${t.states.join(" or ")} under "Where you operate" if you have sites there.`);
  graph.openQuestions.push(
    `Who else loses power in ${GRID_NAMES[t.gridRegion]}: no provider lists which organisations have sites on this grid, so none are shown.`,
    "Builder request: a sourced list of organisations' sites by state, or distributor outage records by suburb.",
  );
  graph.wouldChange.push("A loss that is shorter, or that covers only part of the region.", "Generators or batteries that run for longer, or refuelling.", "Sites on a separate supply, or work moved to another state.");
}

async function organisationOutage(graph, t, { who, horizon, sc, lags, env, ask }) {
  const r = await ask(MINERS.dependencies, { organisation: t.name, depth: 3 }, { question: `Who relies on ${t.name}, step by step?`, env });
  graph.calls.push(r.provenance);
  const d = r.ok ? readDependencies(r.data, graph.origin) : { known: false, nodes: [], links: [] };
  if (!r.ok || !d.known) {
    const rc = await ask(MINERS.contracts, { organisation: t.name }, { question: `Which customers and federal agencies buy from ${t.name}?`, env });
    graph.calls.push(rc.provenance);
    const c = rc.ok ? readContracts(rc.data, graph.origin) : null;
    const downstream = (c?.links || []).filter((l) => l.direction === "downstream");
    if (c && c.known && downstream.length) {
      // Contract links show who relies on it. They are listed, and never counted as exposed.
      for (const l of downstream) relies(graph, c, l, who);
      graph.durationMatters = false;
      graph.assumptions.push(contractNote(c));
      if (!r.ok) graph.openQuestions.push(`The provider that looks up who relies on whom did not answer (${r.provenance.error}).`);
      return;
    }
    graph.openQuestions.push(
      r.ok ? `Nothing published was found that says who relies on ${t.name}, so nobody is shown.` : `The provider that looks up who relies on whom did not answer (${r.provenance.error}).`,
    );
    return;
  }
  const ref = (role) => lags.summary[role] || lags.summary["relies on it"] || { median: 7, min: 7, max: 7, n: 0, cases: [] };
  const items = (r.data?.result?.relies_on_it || []).filter((x) => x.order <= sc.maxOrder);
  const self = who(t.name).id;
  for (const item of items) {
    let prev = graph.origin,
      hop = 0,
      lagSoFar = 0;
    for (const step of item.path || []) {
      const supplier = who(step.supplier),
        customer = who(step.customer);
      // Two spellings of one organisation are not a step, and a company is not its own customer.
      if (customer.id === self) {
        (prev = graph.origin), (hop = 0), (lagSoFar = 0);
        continue;
      }
      if (customer.id === supplier.id) continue;
      const role = "relies on it";
      const lag = Math.max(1, Math.round(ref(role).median * sc.speed));
      lagSoFar += lag;
      hop++;
      addNode(graph, {
        id: customer.id,
        name: customer.name,
        kind: "organisation",
        depth: hop,
        status: status(lagSoFar, horizon),
        exposedFromDay: lagSoFar,
        simulated: true,
        relation: `relies on ${supplier.name} for ${step.supplies}`,
      });
      const from = prev === graph.origin || supplier.id === self ? graph.origin : supplier.id;
      prev = customer.id;
      // Paths to different companies share their first steps, which are one line on the map.
      addLink(graph, {
        from,
        to: customer.id,
        kind: "dependency",
        status: status(lagSoFar, horizon),
        relation: `${customer.name} relies on ${supplier.name} for ${step.supplies}`,
        evidence: [{ quote: step.quote, url: step.source_url, publishedAt: step.document_date, sourceType: step.source_type }],
        documented: true,
        exposedFromDay: lagSoFar,
      });
    }
  }
  const basis = ref("relies on it");
  const stepDays = Math.max(1, Math.round(basis.median * sc.speed));
  graph.assumptions.push(
    basis.n
      ? `Timing comes from past cases. The middle one of ${basis.n} was ${basis.median} days between the first notice and a company that relied on it reporting trouble: ${basis.cases.map((c) => `${c.organisation} (${c.lagDays} days after ${c.incident})`).join("; ")}.`
      : `There is no past case to take the timing from, so ${basis.median} days is assumed.`,
    `In this case each step away from ${t.name} adds ${stepDays} day${stepDays === 1 ? "" : "s"}.`,
    "Every line on the map comes from a published record that one relies on the other. That does not prove trouble would reach them.",
  );
  graph.wouldChange.push("Having another supplier, or a way to carry on by hand.", "Only one product or service failing, not all of them.");
  if (!items.length) graph.openQuestions.push(`Nobody is on record as relying on ${t.name}.`);
}

async function providerOutage(graph, t, { who, horizon, sc, durationHours, cascades, env, ask }) {
  const domains = t.domains.slice(0, 18);
  const batches = [];
  for (let i = 0; i < domains.length; i += 6) batches.push(domains.slice(i, i + 6));
  const duration = { 24: "24h", 168: "7d", 720: "30d" }[durationHours];
  const results = await Promise.all(
    batches.map((b) =>
      ask(
        MINERS.dependencies,
        { domains: b.map((x) => x.domain).join(","), provider: t.provider || t.name, duration },
        { question: `What would a ${duration} ${t.provider || t.name} outage do to ${b.map((x) => x.domain).join(", ")}?`, env },
      ),
    ),
  );
  const names = new Map(domains.map((x) => [x.domain, x.name]));
  for (const r of results) {
    graph.calls.push(r.provenance);
    const o = r.ok ? readOutage(r.data) : null;
    if (!o) continue;
    if (!graph.assumptions.some((a) => o.assumptions.includes(a))) graph.assumptions.push(...o.assumptions);
    graph.wouldChange.push(...o.wouldChange.filter((x) => !graph.wouldChange.includes(x)));
    graph.openQuestions.push(...o.openQuestions.filter((x) => !graph.openQuestions.includes(x)));
    for (const org of o.organisations) {
      const wholly = org.services.filter((s) => s.relies === "wholly" && s.exposure === "full");
      const any = org.services.filter((s) => s.exposure === "full");
      const hit =
        scenarioPick(sc, { wholly, any, affected: org.affected });
      const { id, name } = who(names.get(org.domain) || org.domain, org.domain);
      addNode(graph, {
        id,
        name,
        domain: org.domain,
        kind: "organisation",
        depth: 1,
        status: hit.length ? "simulated" : "unknown",
        simulated: true,
        services: hit.map((s) => ({ service: s.service, hostname: s.hostname, effect: s.effect })),
        affected: org.affected,
      });
      addLink(graph, {
        from: graph.origin,
        to: id,
        kind: "outage",
        status: hit.length ? "simulated" : "unknown",
        relation: hit.length ? `${[...new Set(hit.map((s) => s.service))].join(", ")} fail${hit.length === 1 ? "s" : ""}` : "No reliance seen in public DNS",
        documented: true,
      });
    }
  }
  if (t.region) {
    const regional = domains.filter((x) => (cascades.flatMap((g) => g.links).find((l) => l.kind === "infrastructure" && (l.regions || []).includes(t.region) && l.relation?.startsWith(x.domain))));
    graph.assumptions.push(
      `Seen running in Amazon's Sydney region (${t.region}): ${regional.map((x) => x.domain).join(", ") || "none of these sites"}. This simulation treats all of ${t.provider} as down. A real Sydney outage would be narrower, because the service that looks up its web addresses (Route 53) runs worldwide.`,
    );
  }
  // Worst case: documented dependants of exposed organisations, from the investigated cascades.
  if (sc.maxOrder >= 2) {
    for (const n of graph.nodes.filter((x) => x.depth === 1 && x.status === "simulated")) {
      for (const g of cascades) {
        if (g.origin !== n.id) continue;
        for (const l of g.links.filter((x) => x.kind === "dependency" && x.from === n.id && x.direction === "downstream")) {
          const found = g.nodes.find((x) => x.id === l.to);
          if (!found) continue;
          const dep = who(found.name, found.domain);
          if (dep.id === who(t.provider || t.name).id) continue;
          addNode(graph, { id: dep.id, name: dep.name, kind: "organisation", depth: 2, status: sc.unknownExposed ? "simulated" : "unknown", simulated: true, assumed: true });
          addLink(graph, { from: n.id, to: dep.id, kind: "dependency", status: sc.unknownExposed ? "simulated" : "unknown", relation: l.relation, evidence: l.evidence, documented: true });
        }
      }
    }
    graph.assumptions.push(
      sc.unknownExposed
        ? "Anyone on record as relying on an organisation that is hit is assumed to be hit too."
        : "Anyone who relies on an organisation that is hit is shown, but not counted.",
    );
  }
  // What the provider's own published agreements owe, for the services its dependants are seen to use.
  const provider = t.provider || t.name;
  const uses = cascades
    .flatMap((g) => g.links)
    .filter((l) => l.kind === "infrastructure" && l.status === "observed" && l.to === "provider:" + provider.toLowerCase())
    .flatMap((l) => domains.filter((x) => l.relation.startsWith(x.domain + " ")).map((x) => [who(x.name, x.domain).name, l.relation]));
  graph.terms = termsFor(provider, uses, { 24: 24, 168: 168, 720: 720 }[durationHours], { region: t.region || null });
  const same = "public internet records show who uses it, not how long each could cope without it";
  graph.assumptions.push(
    graph.terms.length
      ? `Who is hit is the same at 24 hours, 7 days and 30 days: ${same}. What changes is how much ${provider} owes its customers under its published agreements, listed separately. That is money off the bill, not payment for losses. A customer's own contract may differ, and it assumes one outage in a 30-day month.`
      : NOTHING_OWED[provider]
        ? `How long it lasts makes no difference here: ${same}. ${NOTHING_OWED[provider].said}: "${NOTHING_OWED[provider].quote}" (${NOTHING_OWED[provider].url}).`
        : `How long it lasts makes no difference here: ${same}. No published recovery time, contract term or legal deadline was read for ${provider}.`,
  );
}

function scenarioPick(sc, { wholly, any, affected }) {
  if (sc.speed > 1) return wholly;
  if (sc.unknownExposed && affected === "unknown") return [{ service: "not known whether it relies on it", hostname: "", effect: "Counted as hit in the worst case." }];
  return any;
}

async function portOutage(graph, t, { who, horizon, sc, lags, env, ask }) {
  const [portRes, contractsRes] = await Promise.all([
    ask(MINERS.port, { port: t.port || "Melbourne" }, { question: `What are current congestion, wait hours and stevedores at ${t.name}?`, env }),
    ask(MINERS.contracts, { organisation: t.name }, { question: `Which published tenants and users rely on ${t.name}?`, env }),
  ]);
  graph.calls.push(portRes.provenance, contractsRes.provenance);

  const port = portRes.ok ? readPort(portRes.data) : null;
  if (port) {
    graph.portConditions = port;
    graph.assumptions.push(
      `${port.port} (${port.locode || "AU"}) before this what-if: ${port.congestionLevel || "unknown"} congestion, and a wait of ${port.waitHours == null ? "unknown length" : `about ${port.waitHours} hours`} (${port.waitHoursBasis || "reported"}).`,
      ...port.caveats,
    );
    graph.wouldChange.push("Shift in container traffic to Port Botany or Port of Brisbane, or manual berth allocation.");
  }

  const contracts = contractsRes.ok ? readContracts(contractsRes.data, graph.origin) : null;
  const lagBase = lags.summary["relies on it"]?.median ?? 4;
  const stepLag = Math.max(1, Math.round(lagBase * sc.speed));

  const tenants = (contracts?.links || []).filter((l) => l.direction === "downstream");
  for (const l of tenants) relies(graph, contracts, l, who);
  if (tenants.length) graph.assumptions.push(contractNote(contracts));
  const seen = new Set(graph.nodes.map((n) => n.id).filter((id) => id !== graph.origin));

  if (port?.stevedores?.length) {
    for (const sName of port.stevedores) {
      const { id: sid, name } = who(sName);
      seen.add(sid);
      const stLag = Math.max(1, Math.round(sc.speed));
      addNode(graph, {
        id: sid,
        name,
        kind: "organisation",
        depth: 1,
        status: status(stLag, horizon),
        exposedFromDay: stLag,
        simulated: true,
        stevedore: true,
        relation: "runs a container terminal there",
      });
      addLink(graph, {
        from: graph.origin,
        to: sid,
        kind: "dependency",
        status: status(stLag, horizon),
        relation: `${name} operates container berths at ${t.name}`,
        evidence: [{ record: `Countersign Maritime (#6596) lists ${sName} as a stevedore at ${t.name}.`, url: null, publisher: "Countersign Maritime (#6596)", publishedAt: null, sourceType: "register record" }],
        documented: true,
        exposedFromDay: stLag,
      });
    }
  }

  if (sc.maxOrder >= 2 && port?.exposedIndustries?.length) {
    const order2Lag = stepLag * 2;
    for (const ind of port.exposedIndustries) {
      const sid = `sector:port:${ind.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      if (seen.has(sid)) continue;
      seen.add(sid);
      const st = sc.unknownExposed ? status(order2Lag, horizon) : "unknown";
      graph.nodes.push({
        id: sid,
        name: ind,
        kind: "sector",
        depth: 2,
        status: st,
        exposedFromDay: order2Lag,
        simulated: true,
      });
      graph.links.push({
        id: `sl_${graph.links.length}`,
        from: graph.origin,
        to: sid,
        kind: "dependency",
        status: st,
        relation: `${ind} downstream exposure if ${t.name} closes`,
        evidence: [{ record: `Countersign Maritime (#6596) names ${ind} among the industries exposed at this port.`, url: null, publisher: "Countersign Maritime (#6596)", publishedAt: null, sourceType: "register record" }],
        documented: false,
        exposedFromDay: order2Lag,
      });
    }
  }

  // No source says how quickly either would feel it.
  const dayOf = (kind) => graph.nodes.find((n) => n.depth && n.kind === kind && n.exposedFromDay)?.exposedFromDay;
  if (dayOf("organisation"))
    graph.assumptions.push(`Assumed delay, not from any source: terminal operators stop on day ${dayOf("organisation")}.`);
  if (dayOf("sector"))
    graph.assumptions.push(
      `Assumed delay, not from any source: industries that use the port feel it on day ${dayOf("sector")}, taken from delays seen in other incidents, none of them a port closure.`,
    );
  if (!seen.size && !tenants.length) {
    graph.openQuestions.push(
      `No outside service could say who relies on ${t.name}.`,
    );
  }
}
