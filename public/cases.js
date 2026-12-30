// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// Best, baseline and worst case for a person's own situation: what if one thing they rely on stopped?
// Worked out in the page from what the two miners said and from figures the person can change. No miner is asked, and
// nothing here is a forecast: the starting figures are Cascade's, and every one of them can be edited.

import { service, aService } from "./words.js";

export const CASES = { best: "Best case", baseline: "Baseline", worst: "Worst case" };
/** How far each case follows the chain: only the thing itself, what leans on it directly, or all the way. */
const REACH = { best: 0, baseline: 1, worst: Infinity };
const REACHES = { best: "Only this fails.", baseline: "This fails, and so does anything that directly relies on it.", worst: "This fails, and everything further along the chain fails with it." };
// Something further back reaches the person only through what relies on it, so each case goes one step more.
const REACHES_BACK = { best: "This fails, and so does what directly relies on it.", baseline: "This fails, then what relies on it, then what relies on that.", worst: REACHES.worst };
export function startCase(thing, delay = null) {
  const days = { best: 1, baseline: 3, worst: 14 };
  const sourced = [];
  if (delay?.status === "checked" && delay.days) {
    for (const k of ["best", "baseline", "worst"]) {
      if (Number.isFinite(delay.days[k]) && delay.days[k] >= 0) {
        days[k] = Math.round(Math.min(365, Math.max(0, delay.days[k])));
        sourced.push(k);
      }
    }
    if (!sourced.includes("best") && days.best > days.baseline) days.best = days.baseline;
    if (!sourced.includes("worst") && days.worst < days.baseline) days.worst = days.baseline;
  }
  return { thing, case: "baseline", days, cover: 0, share: 1, takings: null, sourced };
}

// What each kind is called when a miner says what lies behind something else.
const WORDS = {
  power: /\b(electric\w*|power|energy|grid)\b/i,
  water: /\bwater\b/i,
  fuel: /\b(fuel|petrol|diesel|gas)\b/i,
  transport: /\b(transport\w*|roads?|trucks?|freight|deliver\w*|couriers?|logistics|shipping)\b/i,
  payments: /\b(banks?|banking|payments?|eftpos)\b/i,
  connection: /\b(internet|phones?|telecom\w*|mobile|nbn)\b/i,
  software: /\b(software|cloud|servers?|hosting|websites?|data cent(re|er)s?)\b/i,
  people: /\b(staff|workers?|labour|drivers?)\b/i,
  equipment: /\b(equipment|machin\w*|spare parts)\b/i,
  supplies: /\b(suppliers?|wholesalers?|farms?|farmers?|growers?|manufacturers?)\b/i,
  weather: /\b(weather|rain|seasons?|climate)\b/i,
  rules: /\b(councils?|licen[cs]\w*|regulat\w*|permits?)\b/i,
};

const within = (v, lo, hi, or) => (v !== "" && v != null && Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : or);
/** Figures as typed, made safe to count with. */
export function tidy(a) {
  const start = startCase(a.thing);
  const days = Object.fromEntries(Object.keys(CASES).map((k) => [k, Math.round(within(a.days?.[k], 0, 365, start.days[k]))]));
  return { ...a, days, cover: Math.round(within(a.cover, 0, 365, 0)), share: within(a.share, 0, 1, 1), takings: within(a.takings, 0, 1e9, null) };
}

/** Needs that a miner said rely on `kind`, with the words it used. */
export function leaning(needs, kind) {
  return needs.flatMap((n) => {
    const said = n.kind === kind ? null : n.said.find((s) => WORDS[kind]?.test(s.behind || ""));
    return said ? [{ kind: n.kind, label: n.label, miner: said.miner, words: said.behind }] : [];
  });
}

const BACK = { power: "Electricity", water: "Water", fuel: "Fuel", transport: "Transport and roads", payments: "Banks and payments", connection: "Phone and internet", software: "Software and online services", people: "Workers", equipment: "Equipment", supplies: "Growers and suppliers", weather: "Weather and season", rules: "Licences and rules" };
/** Things not on the person's list that a miner said lie behind something on it. */
export const furtherBack = (needs) =>
  Object.keys(WORDS)
    .filter((k) => !needs.some((n) => n.kind === k) && leaning(needs, k).length)
    .map((k) => ({ kind: k, label: BACK[k], back: true, said: [{ miner: leaning(needs, k)[0].miner, what: BACK[k].toLowerCase(), behind: "" }], names: [] }));

/** One case, worked out. */
export function workOut(result, given, which = given.case) {
  const a = tidy(given);
  const thing = [...result.needs, ...furtherBack(result.needs)].find((n) => n.kind === a.thing);
  if (!thing) return null;
  const seen = new Set([thing.kind]);
  const also = [];
  for (let step = 1, edge = [thing]; edge.length && step <= REACH[which] + (thing.back ? 1 : 0); step++) {
    const next = [];
    for (const from of edge)
      for (const n of leaning(result.needs, from.kind)) {
        if (seen.has(n.kind)) continue;
        seen.add(n.kind);
        next.push({ ...n, step, from: from.kind, fromLabel: from.label });
      }
    also.push(...next);
    edge = next;
  }
  const lasts = a.days[which];
  const stopped = Math.max(0, lasts - a.cover);
  return {
    case: which,
    thing,
    says: (thing.back ? REACHES_BACK : REACHES)[which],
    also,
    lasts,
    cover: a.cover,
    stopped,
    share: a.share,
    // Only from the person's own figure. Without one there is no amount.
    lost: a.takings == null ? null : Math.round(stopped * a.share * a.takings),
    notice: stopped * a.share > 0 ? result.serves : [],
  };
}
export const allCases = (result, a) => Object.keys(CASES).map((k) => workOut(result, a, k));

/** The case as a map: what stopped, what stops with it, you, and who would notice. The rest of what you rely on is faint. */
export function caseMap(result, a) {
  const c = workOut(result, a);
  if (!c) return null;
  const node = (kind, name, depth, more = {}) => ({ id: `mine:${kind}`, name, kind: "sector", status: "simulated", depth, tags: [], ...more });
  const link = (from, to, relation, more = {}) => ({ id: `mine:${from}>${to}`, from: from === "you" ? from : `mine:${from}`, to: to === "you" ? to : `mine:${to}`, kind: "dependency", status: "simulated", relation, ...more });
  const hit = c.notice.length > 0 || c.stopped * c.share > 0;
  const faint = { status: "unknown", standing: "possible", depth: null, linkSteps: 1 };
  const down = new Set([c.thing.kind, ...c.also.map((x) => x.kind)]);
  const rest = result.needs.filter((n) => !down.has(n.kind));
  const far = Math.max(0, ...c.also.map((x) => x.step));
  const place = result.place || null;
  // Only the person has a place, and only when they gave one. Nothing modelled is given a made-up position.
  return {
    incidentId: "mine",
    origin: c.thing.kind,
    mine: true,
    seed: { name: c.thing.label },
    nodes: [
      node(c.thing.kind, c.thing.label, 0),
      ...c.also.map((x) => node(x.kind, x.label, x.step)),
      { id: "you", name: "You", kind: "organisation", place, tags: ["you"], ...(hit ? { status: "simulated", depth: far + 1 } : faint) },
      ...rest.map((n) => node(n.kind, n.label, null, faint)),
      ...c.notice.map((n) => node(n.kind, n.label, far + 2)),
    ],
    links: [
      ...(c.thing.back ? [] : [link(c.thing.kind, "you", `You rely on ${c.thing.said[0].what}`, hit ? {} : { status: "unknown", standing: "possible" })]),
      ...c.also.flatMap((x) => [link(x.from, x.kind, `${aService()} says it relies on ${x.words}`), link(x.kind, "you", `You rely on ${x.label.toLowerCase()}`, hit ? {} : { status: "unknown", standing: "possible" })]),
      ...rest.map((n) => link(n.kind, "you", `You rely on ${n.said[0].what}`, { status: "unknown", standing: "possible" })),
      ...c.notice.map((n) => link("you", n.kind, `${n.said[0].what} rely on you`)),
    ],
    findings: [],
  };
}
