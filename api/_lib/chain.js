// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// What a supplier itself relies on, read from the saved incident maps. Every step here has a published document or a
// public DNS record behind it. Nobody is asked and nothing is paid. A link shows reliance, never that anything failed.
import { listed } from "./entities.js";

const plain = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** One key for an organisation, whichever way it is written. */
export const keyOf = (name) => listed(name)?.code || plain(name);

/** The node for an organisation a miner named, on one map. */
export function nodeOf(g, name) {
  const asx = listed(name);
  return g.nodes.find((x) => x.kind === "organisation" && (plain(x.name) === plain(name) || (asx && x.ticker === asx.code)));
}

const proof = (l) => {
  const e = (l.evidence || []).find((x) => x.url) || l.evidence?.[0];
  return e ? { url: e.url || null, publisher: e.publisher || null, publishedAt: e.publishedAt || null } : null;
};

// One step: who supplies this organisation on any saved map. A dependency link reads outward from where the incident
// began, so "upstream" means the far end supplies the near one, and "downstream" the reverse.
function step(name, cascades) {
  const found = new Map();
  const add = (g, node, l, how) => {
    if (!node) return;
    const source = proof(l);
    const key = keyOf(node.name);
    if (!source || key === keyOf(name)) return;
    const had = found.get(key);
    // A document says more than a DNS record, so it is the one kept.
    if (had && (had.how === "document" || how !== "document")) return;
    found.set(key, { name: node.name, how, says: l.relation, source, incidentId: g.incidentId });
  };
  for (const g of cascades) {
    const me = nodeOf(g, name);
    if (!me) continue;
    const at = (id) => g.nodes.find((n) => n.id === id);
    for (const l of g.links) {
      if (l.kind === "dependency" && l.direction === "upstream" && l.from === me.id) add(g, at(l.to), l, "document");
      else if (l.kind === "dependency" && l.direction === "downstream" && l.to === me.id) add(g, at(l.from), l, "document");
      else if (l.kind === "infrastructure" && l.from === me.id) add(g, at(l.to), l, "public records");
    }
  }
  return [...found.values()].sort((a, b) => Number(b.how === "document") - Number(a.how === "document"));
}

/** What an organisation relies on, and what those rely on in turn, as far as the saved maps go or `steps` allows.
 *  It stops at a provider found only in public DNS: that provider's own website says nothing about the service it sells. */
export function suppliersOf(name, cascades, steps = 2, seen = new Set()) {
  if (steps < 1) return [];
  const trail = new Set([...seen, keyOf(name)]);
  return step(name, cascades)
    .filter((x) => !trail.has(keyOf(x.name)))
    .map((x) => ({ ...x, then: x.how === "document" ? suppliersOf(x.name, cascades, steps - 1, trail) : [] }));
}

/** Suppliers that stand behind two or more of the organisations named: one failure there could reach the person twice. */
export function shared(names) {
  const behind = new Map();
  for (const n of names) {
    const once = new Set();
    // Further along, only documents count: a supplier's website host is too weak a link to call shared.
    const walk = (list, first) => {
      for (const x of (list || []).filter((y) => first || y.how === "document")) {
        const key = keyOf(x.name);
        if (!once.has(key)) {
          once.add(key);
          const had = behind.get(key) || { name: x.name, under: [] };
          had.under.push(n.name);
          behind.set(key, had);
        }
        walk(x.then, false);
      }
    };
    walk(n.relies, true);
  }
  return [...behind.values()].filter((x) => x.under.length > 1).sort((a, b) => b.under.length - a.under.length || a.name.localeCompare(b.name));
}
