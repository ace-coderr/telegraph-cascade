// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// Could this reach you? The ways an incident on record connects to a person: the named organisations the miners
// suggested that appear on a saved map, and incidents in the same industry. Then a small what-if for demand moving
// to another provider. Pure functions, no DOM: the same module runs in the page and in node tests.

import { service } from "./words.js";

/** Every route between the person and an incident on record: each recorded mention of a named organisation, and each
 *  incident in an analogous industry. The selected incident's routes come first. `industry` means an analogous
 *  industry only, never an established link. */
export function routesFor(r, incidentId) {
  const routes = [];
  const seen = new Set();
  for (const need of [...(r.needs || []), ...(r.serves || [])]) {
    for (const n of need.names || [])
      for (const rec of n.record || []) {
        const key = JSON.stringify([rec.incidentId, rec.node, need.kind]);
        if (seen.has(key)) continue;
        seen.add(key);
        routes.push({ incidentId: rec.incidentId, origin: rec.origin, start: rec.start || null, need, name: n.name, node: rec.node, standing: rec.standing, says: rec.says, mode: "named" });
      }
    for (const x of need.alike || []) {
      const key = `${x.incidentId}|industry|${need.kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      routes.push({ incidentId: x.incidentId, origin: x.origin, start: x.start || null, need, name: null, node: null, standing: "possible", says: null, mode: "industry" });
    }
  }
  routes.sort((a, b) => Number(a.incidentId !== incidentId) - Number(b.incidentId !== incidentId));
  return routes;
}

/** The provider the person themselves named, when the miners suggested exactly one that also appears in their own
 *  words. A mention only personalises the what-if wording; it is not proof they are a customer. */
export function mentionedProvider(r, need) {
  const norm = (s) => " " + String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
  const own = [r.about, ...(r.answers || []).map((a) => a.a)].map(norm);
  const names = (need.names || []).filter((n) => norm(n.name).trim().length > 1 && own.some((s) => s.includes(norm(n.name))));
  return names.length === 1 ? names[0].name : null;
}

// Consequences travel along directed links; shared providers and prices are not a path an effect takes.
const PROPAGATES = new Set(["dependency", "effect", "demand"]);

/** Every link that lies on a directed path from the incident origin to `target`: reachable forward from the origin
 *  and backward from the target at once. Cycle safe, with no depth or path cap. Null when no connected path exists;
 *  an empty link list when target is the origin. The input graph is never changed. This shows a possible path of
 *  reliance, never proof that anything propagated. */
export function traceLinks(g, target) {
  const nodes = g?.nodes || [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const findingsById = new Map((g?.findings || []).map((f) => [f.id, f]));
  const origin = nodes.find((n) => n.depth === 0) || null;
  if (!origin || !byId.has(target)) return null;
  if (target === origin.id) return { origin, links: [], nodes: [{ ...origin, distance: 0 }] };
  // Only links that can carry a consequence: both ends on the map, and not backed solely by checks that failed.
  const links = (g.links || []).filter(
    (l) => PROPAGATES.has(l.kind) && byId.has(l.from) && byId.has(l.to) && !((l.findingIds || []).length && l.findingIds.every((id) => findingsById.get(id)?.verification?.failed)),
  );
  const byFrom = new Map(),
    byTo = new Map();
  for (const l of links) {
    if (!byFrom.has(l.from)) byFrom.set(l.from, []);
    if (!byTo.has(l.to)) byTo.set(l.to, []);
    byFrom.get(l.from).push(l);
    byTo.get(l.to).push(l);
  }
  // What can reach the target, walking links backwards.
  const reach = new Set([target]);
  const back = new Set();
  for (const stack = [target]; stack.length; ) {
    const id = stack.pop();
    for (const l of byTo.get(id) || []) {
      if (back.has(l)) continue;
      back.add(l);
      if (!reach.has(l.from)) {
        reach.add(l.from);
        stack.push(l.from);
      }
    }
  }
  if (!reach.has(origin.id)) return null;
  // Forward from the origin along links that lead to the target, breadth first: shortest distances, each link once.
  const dist = new Map([[origin.id, 0]]);
  const out = [];
  const used = new Set();
  for (const q = [origin.id]; q.length; ) {
    const id = q.shift();
    for (const l of byFrom.get(id) || []) {
      if (!back.has(l) || used.has(l)) continue;
      used.add(l);
      out.push(l);
      // Each node is reached once, at its shortest distance.
      if (!dist.has(l.to)) {
        dist.set(l.to, dist.get(id) + 1);
        q.push(l.to);
      }
    }
  }
  return { origin, links: out, nodes: [...dist].filter(([id]) => byId.has(id)).map(([id, d]) => ({ ...byId.get(id), distance: d })) };
}

// A figure the person typed, kept only if it reads as a bounded non-negative amount. Blank stays unknown, never zero.
const number = (v) => ((typeof v === "number" || (typeof v === "string" && v.trim())) && Number.isFinite(+v) && +v >= 0 && +v <= 1e9 ? +v : null);
const whole = (v, max) => v != null && Number.isInteger(v) && v >= 0 && v <= max;

/** Spillover pressure if `extra` diverted units a day land on a provider for `days` days. All volumes in whole units
 *  per day, days a whole number 0-365, capacity above 0 and not below normal. Missing or invalid core figures give
 *  null answers so the caller can ask for them rather than show an invented estimate. The optional own/price pair is
 *  independent: an invalid pair drops only the cost, never the queue. */
export function pressure(inputs, days) {
  const [normal, capacity, extra, own, price] = ["normal", "capacity", "extra", "own", "price"].map((k) => number(inputs[k]));
  const d = number(days);
  const core = whole(normal, 1e9) && whole(capacity, 1e9) && whole(extra, 1e9) && capacity > 0 && normal <= capacity && whole(d, 365);
  if (!core) return { spare: null, queue: null, clear: null, cost: null };
  const spare = capacity - normal;
  const queue = Math.max(0, extra - spare) * d;
  // Days to clear what built up, on spare capacity alone. With no spare it never clears: null, not a number.
  const clear = queue === 0 ? 0 : spare === 0 ? null : Math.ceil(queue / spare);
  // The possible extra bill if every one of the person's own units carried the surcharge, worked in integer cents:
  // a price that cannot be read as cents drops only the cost, never the queue.
  const cents = price != null && Math.abs(price * 100 - Math.round(price * 100)) < 1e-6 ? Math.round(price * 100) : null;
  const pair = own != null && cents != null && Number.isInteger(own) && normal != null && own <= normal;
  const raw = pair ? own * d * cents : null;
  const cost = raw != null && raw <= 9e14 ? raw / 100 : null;
  return { spare, queue, clear, cost };
}

/** The route turned into a schematic graph for the stage: the recorded path if one exists, then a possible shift in
 *  demand to an alternative provider, a queue if one could build or cannot be ruled out, you, and who would notice.
 *  Connections, not locations: no node carries a place. Null when there is no path or the target is not on the map. */
export function rippleMap(r, route, g, inputs, days) {
  if (!g || !route) return null;
  const industry = route.mode !== "named";
  const traced = industry ? null : traceLinks(g, route.node);
  if (!industry && !traced) return null;
  const originNode = industry ? g.nodes.find((n) => n.depth === 0) : traced.origin;
  if (!originNode) return null;
  // The same estimate the panel shows, on the days the person typed: blank, negative or fractional stays unknown.
  const p = pressure(inputs || {}, days);
  const dNum = Number(days);
  const dLabel = Number.isInteger(dNum) && dNum >= 0 && dNum <= 365 ? `${dNum} ${dNum === 1 ? "day" : "days"}` : "the days chosen";
  const needLabel = route.need?.label || "What you rely on";
  const nodes = [];
  const links = [];
  const node = (id, name, depth, more = {}) => (nodes.push({ id, name, kind: "sector", status: "simulated", depth, tags: [], ...more }), id);
  // One id per link, however many run between the same two nodes.
  const link = (from, to, relation, more = {}) => links.push({ id: `rip:l${links.length}`, from, to, kind: "dependency", status: "simulated", relation, ...more });
  // The recorded origin is drawn as rip:origin; every other recorded node gets a record id, so no link dangles.
  const nid = (id) => (id === originNode.id ? "rip:origin" : `rip:record:${id}`);
  node("rip:origin", route.hypothesis ? "If another provider stopped" : originNode.name, 0, { kind: route.hypothesis ? "sector" : originNode.kind });
  let far = 0;
  if (traced) {
    for (const n of traced.nodes)
      if (n.id !== originNode.id) node(nid(n.id), n.name, n.distance, { kind: n.kind, standing: n.standing === "possible" ? "possible" : null });
    for (const l of traced.links) link(nid(l.from), nid(l.to), l.relation || "relies on it");
    far = Math.max(0, ...traced.nodes.map((n) => n.distance));
  }
  // A specific alternative is shown only when the person mentioned it too.
  const mentioned = industry && !route.hypothesis ? mentionedProvider(r, route.need) : null;
  const altName = mentioned ? `Could ${mentioned} take extra orders?` : industry ? `Your alternative for ${needLabel.toLowerCase()}` : `A different provider to ${route.name}`;
  node("rip:shift", `Possible shift in ${needLabel.toLowerCase()} demand`, far + 1);
  link(traced ? nid(route.node) : "rip:origin", "rip:shift", industry ? `If customers of ${needLabel.toLowerCase()} had to move (your idea)` : `If you could not use ${route.name} (your idea)`);
  node("rip:alt", altName, far + 2);
  link("rip:shift", "rip:alt", `The demand lands on ${altName.toLowerCase()}`);
  // A queue is drawn only when it could build or cannot be ruled out; a covered switch adds none.
  const queued = p.queue == null || p.queue > 0;
  if (queued) {
    node("rip:queue", p.queue == null ? "Queue: not enough figures to say" : `Queue: about ${p.queue} extra units over ${dLabel}`, far + 3, { standing: p.queue == null ? "possible" : null });
    link("rip:alt", "rip:queue", p.queue == null ? "Whether it could keep up is unknown" : "More arrives than the spare it has each day");
  }
  node("you", "You", far + (queued ? 4 : 3), { kind: "organisation", standing: "possible", tags: ["you"] });
  link(queued ? "rip:queue" : "rip:alt", "you", queued ? "Your orders could be delayed" : "Your orders are covered: no queue reaches you", { standing: "possible" });
  if (queued)
    for (const s of r.serves || []) {
      const id = `rip:serve:${s.kind}`;
      node(id, s.label, far + 5);
      link("you", id, `${s.said?.[0]?.what || s.label} could notice`);
    }
  if (p.cost != null) {
    node("rip:cost", `Possible extra bill: A$${p.cost.toLocaleString("en-AU")}`, far + 4);
    link("rip:alt", "rip:cost", "If the surcharge applies to every one of your units");
  }
  return {
    incidentId: `ripple:${route.incidentId}:${route.mode}:${route.node || route.need?.kind || "any"}`,
    origin: "rip:origin",
    mine: true,
    seed: { name: nodes[0].name }, // for a hypothesis this is "If another provider stopped", not a real incident
    nodes,
    links,
    findings: [],
  };
}

/** What a screen calls one of the two general answers. Their own names are under "How this works". */
export const aiName = (r, name) => `${r.heard.findIndex((h) => h.miner === name) === 1 ? "Second" : "First"} ${service()}`;
