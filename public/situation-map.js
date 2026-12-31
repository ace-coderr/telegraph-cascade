// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// A person's own situation as a map: you, what you rely on, who is named for each thing, who relies on you, and any
// recorded incident that names one of them. Built from the answer already on screen, so nobody is asked and nothing is
// sent. What the AI services suggested is never drawn as fact, nobody is counted as affected, and a position is only
// used when our records already hold one. Pure functions, no DOM: the same module runs in the page and in node tests.
import { PLACES, placeFor } from "./places.js";
import { inShort } from "./next.js";

const plain = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9&]+/g, " ").trim();
const spaced = (s) => ` ${plain(s)} `;
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);

// ---------- where the person is, read from their words while the answer is still on its way ----------
// The same towns the server knows (api/_lib/conditions.js and grid.js), so the waiting map and the answer agree. A test
// holds the two together.
export const TOWNS = {
  Sydney: ["NSW", -33.8688, 151.2093], Newcastle: ["NSW", -32.9283, 151.7817], Wollongong: ["NSW", -34.4278, 150.8931], Dubbo: ["NSW", -32.2569, 148.6011],
  Melbourne: ["VIC", -37.8136, 144.9631], Geelong: ["VIC", -38.1499, 144.3617], Ballarat: ["VIC", -37.5622, 143.8503], Bendigo: ["VIC", -36.757, 144.2794],
  Brisbane: ["QLD", -27.4698, 153.0251], Cairns: ["QLD", -16.9186, 145.7781], Townsville: ["QLD", -19.259, 146.8169], "Gold Coast": ["QLD", -28.0167, 153.4], Toowoomba: ["QLD", -27.5598, 151.9507],
  Perth: ["WA", -31.9505, 115.8605], Bunbury: ["WA", -33.3271, 115.6414], Albany: ["WA", -35.0228, 117.8814], Kalgoorlie: ["WA", -30.7489, 121.466],
  Adelaide: ["SA", -34.9285, 138.6007], "Mount Gambier": ["SA", -37.8284, 140.7804], Hobart: ["TAS", -42.8821, 147.3272], Launceston: ["TAS", -41.4332, 147.1441],
  Canberra: ["ACT", -35.2809, 149.13], Darwin: ["NT", -12.4634, 130.8456], "Alice Springs": ["NT", -23.698, 133.8807],
};
const STATES = { NSW: "new south wales", VIC: "victoria", QLD: "queensland", WA: "western australia", SA: "south australia", TAS: "tasmania", ACT: "australian capital territory", NT: "northern territory" };

/** The one place the words name: a town, else a state. Null when they name none, or places in two states. */
export function placeFromWords(text) {
  const said = String(text || "");
  const towns = Object.keys(TOWNS).filter((t) => new RegExp(`\\b${t}\\b`, "i").test(said));
  const states = new Set(towns.map((t) => TOWNS[t][0]));
  for (const [code, name] of Object.entries(STATES))
    if (new RegExp(`\\b${name}\\b`, "i").test(said) || new RegExp(`\\b${code}\\b`).test(said)) states.add(code);
  if (states.size !== 1) return null;
  const [region] = states;
  if (towns.length !== 1) return { area: region, region, lat: null, lon: null, country: "Australia" };
  const [, lat, lon] = TOWNS[towns[0]];
  return { city: towns[0], region, lat, lon, country: "Australia" };
}

// ---------- where an organisation is, only as our records have it ----------
const HELD = new Map(Object.entries(PLACES).map(([id, place]) => [plain(id.replace(/^(org|provider):/, "").replace(/-/g, " ")), place]));
const recorded = (maps, incidentId, id) => maps.get(incidentId)?.nodes.find((n) => n.id === id) || null;
function placeOf(name, records, maps) {
  for (const r of records) {
    const node = recorded(maps, r.incidentId, r.node);
    const place = node && placeFor(node);
    if (place?.lat != null) return place;
  }
  const held = HELD.get(plain(name));
  return held?.lat != null ? held : null;
}

// ---------- how each part looks ----------
// A picture for each kind of thing, and one short word for it where there is little room.
const LOOK = {
  supplies: ["cart", "Supplies"], power: ["bolt", "Power"], water: ["drop", "Water"], fuel: ["fuel", "Fuel"], transport: ["truck", "Transport"], payments: ["card", "Payments"],
  connection: ["wifi", "Internet"], software: ["cloud", "Software"], people: ["user", "Workers"], equipment: ["hammer", "Equipment"], rules: ["book", "Licences"], weather: ["rain", "Weather"],
  customers: ["bag", "Customers"], resellers: ["parcel", "Businesses"], community: ["people", "Community"],
};
const tidy = (s) => String(s || "").trim().replace(/[.\s]+$/, "");
/** What the grid operator's notices say for the one state the person gave. Null when it was not read. */
function gridReading(r) {
  const [state, more] = r.states || [];
  if (!state || more) return null;
  const at = (r.grid?.regions || []).find((x) => x.states?.includes(state));
  if (!at || typeof at.supplyLost !== "boolean") return null;
  return at.supplyLost ? { bad: true, text: "Grid outage reported" } : { bad: false, text: "No grid outage reported" };
}
/** The storm risk near the person. Null when it was not read, which the panel says is unknown, not low. */
const stormReading = (now) => (now?.storm ? { bad: ["HIGH", "SEVERE"].includes(now.storm.level), text: `${now.named ? "" : `${now.city}: `}${now.storm.level.toLowerCase()} storm risk` } : null);

// ---------- the map ----------
const YOU = "me:you";
const orgKey = (n) => n.org || plain(n.name);
/** The id on the map of a company the answer names, so the panel can point at it. */
export const orgId = (n) => `me:org:${orgKey(n)}`;
const whereYouAre = (place) => (place?.lat != null ? `You, in ${place.city}` : place?.area ? "You" : "You (location not known)");
function youNode(place) {
  const said = place?.lat != null ? "The town you named. Your exact address is not known." : place?.area ? "Only the state is known, so no point is drawn." : "No town or state was read from your words, so you are drawn in the middle of Australia.";
  return { id: YOU, you: true, cls: "you", icon: "pin", short: place?.lat != null ? place.city : place?.area || "", name: whereYouAre(place), kind: "you", status: "you", depth: null, step: 0, prio: 850, place: place || null, tags: ["you"], aria: said, chain: [] };
}
const graphOf = (id, nodes, links) => ({ incidentId: id, origin: YOU, centre: YOU, situation: true, seed: { name: "You" }, nodes, links, findings: [] });

/** What is shown while an answer is on its way: you, where your words put you, and nothing else. `asking` keeps the two
 *  sides open with empty places, so it is plain that something is coming. */
export function waitingGraph(words, { asking = false } = {}) {
  return { ...graphOf(`me:wait:${hash(words)}`, [youNode(placeFromWords(words))], []), asking };
}

/** The words a person wrote themselves, to tell what they named from what was suggested to them. */
const ownWords = (r) => spaced([r.about, ...(r.answers || []).map((a) => a.a)].join(" "));
// The panel's rule: shown openly when both services gave the name, we hold our own record of it, or they typed it.
// One service alone can make a company up, so its other names are not drawn.
const openly = (n, typed) => typed || (n.open ?? ((n.by?.length || 0) > 1 || (n.record?.length || 0) > 0));

/**
 * The answer as a graph. `maps` are saved incident maps already read, by incident id: they add where an organisation on
 * record is. `by` is "you" for a list the person typed themselves, where nothing was suggested.
 */
export function situationGraph(r, { maps = new Map(), by = "ai", now = null } = {}) {
  const nodes = [{ ...youNode(r.place), reading: stormReading(now) }];
  const links = [];
  const byId = new Map([[YOU, nodes[0]]]);
  const add = (n) => (byId.has(n.id) ? byId.get(n.id) : (nodes.push(n), byId.set(n.id, n), n));
  const link = (from, to, pick, more) => {
    const id = `me:l:${from}>${to}`;
    let l = links.find((x) => x.id === id);
    if (!l) links.push((l = { id, from, to, pick, kind: "dependency", status: "suggested", standing: "", ai: by === "ai", typed: by !== "ai", ...more }));
    return l;
  };
  const own = ownWords(r);
  const named = (name) => by !== "ai" || own.includes(spaced(name));
  const suggested = by === "ai" ? "Suggested by AI, not checked." : "You named it.";
  const first = by === "ai" ? inShort(r) : null;
  const orgs = new Map(); // key -> { node, name, records }

  const side = (rows, down) => {
    for (const row of rows || []) {
      const id = `me:${down ? "serve" : "need"}:${row.kind}`;
      const isFirst = !down && first?.kind === row.kind;
      // The thing named and what would follow are read from the one item, so the two always match.
      const item = isFirst ? { what: first.what, ifLost: first.loss } : (row.said || []).find((x) => x.ifLost) || row.said?.[0] || {};
      const [look, short] = LOOK[row.kind] || ["question", row.label];
      const node = add({
        id,
        name: row.label,
        icon: look,
        short,
        what: capital(tidy(item.what)),
        loss: tidy(item.ifLost),
        by,
        reading: row.kind === "power" ? gridReading(r) : row.kind === "weather" ? stormReading(now) : null,
        kind: "sector",
        status: "suggested",
        depth: 1,
        step: 1,
        prio: isFirst ? 800 : down ? 640 : 650,
        cls: down ? "thing serve" : "thing",
        side: down ? "serves" : "needs",
        first: isFirst,
        tag: isFirst ? "Could stop you first" : null,
        tags: [],
        aria: `${down ? "Who relies on you" : "Something you rely on"}: ${row.label}. ${suggested}`,
      });
      const l = down ? link(YOU, id, id, { relation: `${row.label} rely on you` }) : link(id, YOU, id, { relation: `You rely on ${row.label.toLowerCase()}`, first: isFirst });
      node.chain = [l.id];
      for (const n of row.names || []) {
        const typed = named(n.name);
        if (!openly(n, typed)) continue;
        const key = orgKey(n);
        let had = orgs.get(key);
        if (!had) {
          had = { name: n.name, records: [], under: [], typed, node: null };
          had.node = add({ id: orgId(n), name: n.name, kind: "organisation", status: "unknown", standing: "possible", depth: 2, step: 2, prio: typed ? 160 : 100, side: down ? "serves" : "needs", under: id, tags: [] });
          orgs.set(key, had);
        }
        had.typed ||= typed;
        had.under.push(row.label.toLowerCase());
        for (const x of n.record || []) if (!had.records.some((y) => y.incidentId === x.incidentId && y.node === x.node)) had.records.push(x);
        const m = down ? link(id, had.node.id, had.node.id, { relation: `${n.name}: named under ${row.label.toLowerCase()}` }) : link(had.node.id, id, had.node.id, { relation: `${n.name}: named for ${row.label.toLowerCase()}` });
        if (!had.node.chain) had.node.chain = down ? [...node.chain, m.id] : [m.id, ...node.chain];
      }
    }
  };
  side(r.needs, false);
  side(r.serves, true);

  // What our records say about each organisation, with the map's own standing and colours.
  const beganAt = new Map(); // incident id -> the node that stands for it
  for (const o of orgs.values()) {
    const own = o.records.find((x) => x.standing === "origin");
    for (const x of o.records.filter((y) => y.standing === "origin")) beganAt.set(x.incidentId, o.node);
    const hit = o.records.find((x) => x.standing === "affected");
    if (own) Object.assign(o.node, { depth: 0, status: "origin", standing: "", tag: "Incident began here", prio: 600 });
    else if (hit) {
      const node = recorded(maps, hit.incidentId, hit.node);
      const status = node?.status || /\((\w+)\)\s*$/.exec(hit.says || "")?.[1] || "reported";
      Object.assign(o.node, { depth: Math.min(4, Math.max(1, node?.depth || 1)), status, standing: "", prio: 400 });
    }
    const place = placeOf(o.name, o.records, maps);
    o.node.place = place;
    const record = o.records.map((x) => x.says).join(". ");
    o.node.aria = `Named for ${[...new Set(o.under)].join(" and ")}. ${o.typed ? "You named it." : suggested}${record ? ` On record: ${record}.` : ""}${place ? ` Head office in ${place.city}.` : " Its head office is not on record."}`;
  }
  for (const o of orgs.values())
    for (const x of o.records) {
      if (x.standing === "origin") continue;
      let at = beganAt.get(x.incidentId);
      if (!at) {
        const map = maps.get(x.incidentId);
        const origin = map?.nodes.find((n) => n.id === map.origin) || null;
        const place = (origin && placeFor(origin)) || HELD.get(plain(x.origin)) || null;
        at = add({ id: `me:inc:${x.incidentId}`, name: x.origin, kind: "organisation", status: "origin", depth: 0, step: 3, prio: 350, tag: "Recorded incident", side: o.node.side, under: o.node.id, place: place?.lat != null ? place : null, tags: [], aria: `${place?.lat != null ? `Head office in ${place.city}.` : "Location not known."}` });
        beganAt.set(x.incidentId, at);
      }
      if (at === o.node) continue;
      const possible = x.standing === "possible";
      const l = link(at.id, o.node.id, at.id, possible ? { kind: "effect", status: "unknown", standing: "possible", ai: false, typed: false, relation: x.says } : { kind: "effect", status: o.node.status, standing: "consequence", ai: false, typed: false, relation: x.says });
      if (!at.chain) at.chain = [l.id, ...o.node.chain];
    }
  // A thing with a named company that is on record carries the mark itself, for where the company has no room.
  for (const o of orgs.values()) {
    const under = byId.get(o.node.under);
    const worst = o.records.some((x) => x.standing !== "possible") ? "hit" : o.records.length ? "linked" : null;
    if (under && worst && under.record !== "hit") under.record = worst;
  }
  return graphOf(`me:${hash(JSON.stringify([r.about, r.answers, r.place, by]))}`, nodes, links);
}

/** The exposure check's own lists as a map: what the person typed, with nothing suggested. */
export function typedGraph(input) {
  const names = (list) => (list || []).map((name) => ({ name, org: plain(name), open: true, record: [] }));
  const row = (kind, label, list) => (list?.length ? [{ kind, label, said: [], names: names(list) }] : []);
  const states = input.states || [];
  return situationGraph(
    { about: "", answers: [], place: states.length === 1 ? { area: states[0], region: states[0], lat: null, lon: null } : null, needs: row("supplies", "Suppliers and providers", input.suppliers), serves: row("customers", "Major customers", input.customers) },
    { by: "you" },
  );
}

// The two places a simulation puts a target that are not a company's head office, as api/_lib/detonate.js has them.
const SITES = {
  "provider:aws-sydney": { city: "Sydney", country: "Australia", lat: -33.8688, lon: 151.2093 },
  "infra:port-of-melbourne": { city: "Melbourne", country: "Australia", lat: -37.8328, lon: 144.9183 },
};

/** A what-if that was refused or failed: the thing asked about and nothing else, so no map suggests it ran. */
export function notRunMap(target, known = []) {
  const held = SITES[target.id] || placeOf(target.name, [], new Map()) || placeFor(known.find((n) => n.id === target.id) || { id: target.id });
  const area = target.states?.[0] || (target.region && STATES[target.region] ? target.region : null);
  const place = held?.lat != null ? held : area ? { area, region: area, lat: null, lon: null } : null;
  const where = held?.lat != null ? ` At ${held.city}.` : area ? "" : " Location not known.";
  const node = { id: target.id, name: target.name, kind: "organisation", status: "unknown", depth: null, step: 0, prio: 900, place, tag: "Not simulated", tags: [], aria: `The run was not made.${where}`, chain: [] };
  return { ...graphOf(`notrun:${target.id}`, [node], []), origin: target.id, centre: target.id, notRun: true, seed: { name: target.name } };
}
