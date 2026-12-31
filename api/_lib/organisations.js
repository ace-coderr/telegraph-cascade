// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// One organisation, one id. A company is written more than one way: NAB in one saved map, National Australia Bank in
// another, officeworks.com.au where only its web address is known. Two names are joined only when our maps record the
// same web address for them, or when the pair is on the short list below. Never by share code: Bunnings, Kmart and
// Officeworks all trade as WES and are three businesses.
import { keyOf } from "./capabilities.js";

// The first spelling of each is the one shown.
export const SPELLINGS = [
  ["National Australia Bank", "NAB"],
  ["Commonwealth Bank", "CommBank", "Commonwealth Bank of Australia"],
  ["Department of Home Affairs", "Home Affairs"],
  ["Woolworths Group", "Woolworths"],
  ["Coles", "Coles Group"],
  ["Telstra", "Telstra Group"],
  ["Australia Post", "AusPost"],
  ["Australian Taxation Office", "ATO"],
  ["Australian Securities and Investments Commission", "ASIC"],
  ["Amazon Web Services", "AWS"],
];

// "Woolworths Group Limited" is Woolworths Group: the legal ending goes before the id is made.
const idOf = (name) => keyOf(String(name || "").replace(/\b(pty\.?\s+)?(ltd|limited)\b\.?/gi, " "));
const address = (s) => String(s || "").trim().toLowerCase().replace(/^www\./, "");
const isAddress = (s) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(String(s || "").trim());
// A real name reads better than a web address, and the same two names must always give the same one.
const better = (a, b) => isAddress(a) - isAddress(b) || a.length - b.length || a.localeCompare(b);

/** `who(name, domain)` gives the organisation's one id and the one name to show for it. */
export function organisations(cascades) {
  const byDomain = new Map();
  const byId = new Map();
  for (const g of cascades)
    for (const n of g.nodes) {
      if (n.kind !== "organisation") continue;
      (byId.get(n.id) || byId.set(n.id, new Set()).get(n.id)).add(n.name);
      if (n.domain) (byDomain.get(address(n.domain)) || byDomain.set(address(n.domain), new Set()).get(address(n.domain))).add(n.id);
    }
  const groups = SPELLINGS.map((names) => {
    const ids = names.map(idOf);
    // The id our maps already use, so that their places and their own dependants are found under it.
    return { name: names[0], ids, id: ids.find((id) => byId.has(id)) || ids[0] };
  });
  const groupOf = (id) => groups.find((g) => g.ids.includes(id));
  return function who(name, domain) {
    const said = String(name || "").trim();
    const recorded = byDomain.get(address(domain)) || (isAddress(said) ? byDomain.get(address(said)) : null);
    const id = recorded ? [...recorded].sort()[0] : idOf(said);
    const group = groupOf(id);
    if (group) return { id: group.id, name: group.name };
    return { id, name: [said, ...(byId.get(id) || [])].filter(Boolean).sort(better)[0] };
  };
}

const RANK = { documented: 0, unknown: 1, simulated: 2 };
const further = (a, b) => ((RANK[b] ?? -1) > (RANK[a] ?? -1) ? b : a);
const earliest = (a, b) => (a == null ? b : b == null ? a : Math.min(a, b));
const union = (a, b, key) => [...new Map([...(a || []), ...(b || [])].map((x) => [key(x), x])).values()];

/** Puts an organisation on the map, or folds it into the one already there: the nearest step, the earliest day, and
 *  counted if either way of reaching it counts. */
export function addNode(graph, node) {
  const had = graph.nodes.find((n) => n.id === node.id);
  if (!had) return void graph.nodes.push(node);
  const [near, far] = node.depth < had.depth ? [node, had] : [had, node];
  const day = earliest(had.exposedFromDay, node.exposedFromDay);
  const services = union(had.services, node.services, (s) => `${s.service}|${s.hostname}`);
  const assumed = had.assumed && node.assumed;
  const name = [had.name, node.name].sort(better)[0];
  Object.assign(had, { ...far, ...near, name, depth: near.depth, status: further(had.status, node.status) });
  if (day != null) had.exposedFromDay = day;
  if (services.length) had.services = services;
  if (!assumed) delete had.assumed;
}

/** Draws a line once. The same claim read twice keeps the evidence of both, and nobody is linked to itself. */
export function addLink(graph, link) {
  if (link.from === link.to) return;
  const had = graph.links.find((l) => l.from === link.from && l.to === link.to && l.kind === link.kind && l.relation === link.relation);
  if (!had) return void graph.links.push({ id: `sl_${graph.links.length}`, ...link });
  if (link.evidence) had.evidence = union(had.evidence, link.evidence, (e) => JSON.stringify([e.url, e.quote, e.record]));
  had.status = further(had.status, link.status);
  const day = earliest(had.exposedFromDay, link.exposedFromDay);
  if (day != null) had.exposedFromDay = day;
}
