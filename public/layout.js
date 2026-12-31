// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Positions for cascade nodes in two layouts that share one coordinate space:
//   geo    headquarters where they are in the world. Organisations with no recorded location are kept on land beside
//          the one that links them (marked "?"), or the middle of Australia when that one is overseas.
//          Nothing is drawn in the sea.
//   rings  origin in the centre, one ring per order of consequence.
import { placeFor } from "./places.js";
import { ashore, onLand, WORLD } from "./land.js";

export const project = (lon, lat) => [(lon - 110) * 16.2, (-lat - 7) * 18];
export const CENTER = [384, 362];
export { WORLD };
const WEST = WORLD.x / 16.2 + 110;
const onMap = (p) => project(p.lon < WEST ? p.lon + 360 : p.lon, p.lat);
const TAU = Math.PI * 2;
const hash = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// Possible exposure: one link from the origin by default, all of it or none when the switch says so.
const shown = (n, exposure) => n.standing !== "possible" || (exposure == null ? (n.linkSteps ?? 1) <= 1 : exposure);
const ringOf = (n) => n.depth ?? n.linkSteps ?? 99;

export function parentsOf(graph) {
  const origin = graph.nodes.find((n) => n.depth === 0);
  const parent = new Map();
  const depth = new Map(graph.nodes.map((n) => [n.id, ringOf(n)]));
  for (const l of graph.links) {
    if (l.kind === "infrastructure") continue;
    const [a, b] = (depth.get(l.from) ?? 99) <= (depth.get(l.to) ?? 99) ? [l.from, l.to] : [l.to, l.from];
    if (!parent.has(b) && b !== origin?.id) parent.set(b, a);
  }
  return parent;
}

// Where a state's name is written for someone of whom only the state is known. It is a label over the shaded state,
// never a dot: nothing says where in the state they are.
const AREA = { WA: [193, 348], NT: [411, 243], SA: [391, 424], QLD: [562, 277], NSW: [517, 472], VIC: [522, 527], TAS: [549, 655], ACT: [633, 509] };

export function geoLayout(graph, { showProviders = false, exposure = null } = {}) {
  const pos = new Map();
  const origin = graph.nodes.find((n) => n.depth === 0);
  const parent = parentsOf(graph);
  const orbiting = [];
  const areas = [];
  const docked = [];
  for (const n of graph.nodes) {
    const p = placeFor(n);
    if (n.depth !== 0 && p?.lat == null && AREA[p?.area]) {
      areas.push([n.id, p.area]);
      continue;
    }
    const overseas = p?.lat != null && p.country !== "Australia";
    if (n.depth === 0) {
      pos.set(n.id, { xy: p?.lat != null ? onMap(p) : [...CENTER], placed: p?.lat != null, overseas });
      continue;
    }
    if (n.kind === "provider" && !showProviders) continue;
    // Location not known: listed beside the map instead.
    if (n.offMap) continue;
    if (!shown(n, exposure)) continue;
    if ((n.tenant || n.stevedore) && p?.lat != null) {
      docked.push([n.id, onMap(p)]);
      continue;
    }
    // For demand that may move between shops, the Australian operation matters, not a head office overseas. Its
    // location is not recorded, so those stay beside the origin.
    const local = overseas && (n.tags || []).includes("possible beneficiary");
    if (p?.lat != null && !local && n.kind !== "market" && n.kind !== "sector") pos.set(n.id, { xy: onMap(p), placed: true, overseas });
    else orbiting.push(n);
  }
  // Orbits: market and sector nodes beside their company; unplaced organisations beside the node that links them.
  const counts = new Map();
  for (const n of orbiting.sort((a, b) => (a.depth ?? 9) - (b.depth ?? 9))) {
    let anchor = parent.get(n.id);
    while (anchor && !pos.has(anchor) && parent.has(anchor)) anchor = parent.get(anchor);
    let base = pos.get(anchor) || pos.get(origin?.id) || { xy: CENTER };
    // Cascade follows effects in Australia, so an organisation with no recorded place is not drawn overseas.
    if (base.overseas && n.kind !== "market") base = { xy: CENTER };
    const k = counts.get(anchor) || 0;
    counts.set(anchor, k + 1);
    const r = n.kind === "market" ? 34 : n.kind === "sector" ? 52 : 66 + 16 * Math.floor(k / 7);
    const a = (hash(anchor) % 360) * (Math.PI / 180) + k * 0.92 + (n.kind === "market" ? -0.6 : 0);
    pos.set(n.id, { xy: besideOnLand(base.xy, a, r, pos), placed: false, orbit: anchor });
  }
  relax(pos, graph);
  fanInland(pos, docked);
  // Added last: a state's name is not pushed about like a company.
  for (const [id, area] of areas) pos.set(id, { xy: [...AREA[area]], placed: true, area });
  return pos;
}

// Many tenants of one port share its point. Pushed apart freely, some went over Bass Strait to Tasmania, so they are
// fanned out on the inland side, each with a line back to the port. The port is on a south coast.
function fanInland(pos, docked) {
  let at = 0;
  for (let ring = 0; at < docked.length; ring++) {
    const r = 42 + 30 * ring;
    const room = Math.floor((Math.PI * r) / 29);
    const row = docked.slice(at, at + room);
    row.forEach(([id, [x, y]], i) => {
      const a = Math.PI + ((i + 0.5) * Math.PI) / row.length;
      pos.set(id, { xy: ashore([x + r * Math.cos(a), y + r * Math.sin(a)]), placed: true, home: [x, y] });
    });
    at += row.length;
  }
}

// The first free spot on land going round the anchor, then a little further out.
function besideOnLand([x, y], a, r, pos) {
  let dry = null;
  for (let out = 0; out < 6; out++)
    for (let k = 0; k < 14; k++) {
      const [turn, far] = [a + k * 0.45, r + out * 24];
      const p = [x + far * Math.cos(turn), y + far * Math.sin(turn)];
      if (!onLand(p)) continue;
      dry ||= p;
      if ([...pos.values()].every((v) => Math.hypot(v.xy[0] - p[0], v.xy[1] - p[1]) > 34)) return p;
    }
  return dry || ashore([x + r * Math.cos(a), y + r * Math.sin(a)]);
}

// Push overlapping nodes apart while keeping each close to where its evidence puts it. Displaced nodes keep a
// leader line to their true location, as on a printed map. One pushed off the coast goes back to the nearest shore.
function relax(pos, graph, iterations = 90) {
  const ids = [...pos.keys()];
  const home = new Map(ids.map((id) => [id, [...pos.get(id).xy]]));
  const size = new Map(graph.nodes.map((n) => [n.id, n.depth === 0 ? 34 : n.kind === "market" || n.kind === "provider" ? 20 : 25]));
  // A company with a known address gives way less than one whose place is not known.
  const give = (id) => (pos.get(id).placed ? 1 : 4);
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const a = pos.get(ids[i]).xy,
          b = pos.get(ids[j]).xy;
        const min = (size.get(ids[i]) + size.get(ids[j])) / 2 + 4;
        let dx = b[0] - a[0],
          dy = b[1] - a[1];
        let d = Math.hypot(dx, dy);
        if (d >= min) continue;
        if (d < 0.01) [dx, dy, d] = [Math.cos(i + j), Math.sin(i + j), 1];
        const share = give(ids[i]) / (give(ids[i]) + give(ids[j]));
        const push = (min - d) / d;
        a[0] -= dx * push * share;
        a[1] -= dy * push * share;
        b[0] += dx * push * (1 - share);
        b[1] += dy * push * (1 - share);
      }
    for (const id of ids) {
      const p = pos.get(id).xy,
        h = home.get(id);
      const pull = pos.get(id).placed ? 0.07 : 0.02;
      p[0] += (h[0] - p[0]) * pull;
      p[1] += (h[1] - p[1]) * pull;
      [p[0], p[1]] = ashore(p);
    }
  }
  for (const id of ids) {
    const v = pos.get(id),
      h = home.get(id);
    if (v.placed && Math.hypot(v.xy[0] - h[0], v.xy[1] - h[1]) > 9) v.home = h;
  }
}

export function ringLayout(graph, { showProviders = false, exposure = null } = {}) {
  const pos = new Map();
  const parent = parentsOf(graph);
  const children = new Map();
  const nodes = graph.nodes.filter((n) => (n.kind !== "provider" || showProviders || n.depth === 0) && shown(n, exposure));
  const visible = new Set(nodes.map((n) => n.id));
  const origin = nodes.find((n) => n.depth === 0);
  if (!origin) return pos;
  for (const n of nodes) {
    if (n === origin) continue;
    const p = n.kind !== "provider" && visible.has(parent.get(n.id)) ? parent.get(n.id) : origin.id;
    if (!children.has(p)) children.set(p, []);
    children.get(p).push(n);
  }
  const leaves = new Map();
  const count = (id, seen = new Set()) => {
    if (seen.has(id)) return 1;
    seen.add(id);
    const kids = children.get(id) || [];
    const v = kids.length ? kids.reduce((s, k) => s + count(k.id, seen), 0) : 1;
    leaves.set(id, v);
    return v;
  };
  count(origin.id);
  const maxDepth = Math.max(1, ...nodes.map((n) => (n.kind === "provider" ? 0 : n.depth ?? n.linkSteps ?? 1)));
  const step = Math.min(118, 330 / maxDepth);
  pos.set(origin.id, { xy: [...CENTER], placed: true });
  const place = (id, a0, a1, d, seen = new Set()) => {
    if (seen.has(id)) return;
    seen.add(id);
    const kids = (children.get(id) || []).sort((a, b) => (a.kind > b.kind ? 1 : -1) || a.name.localeCompare(b.name));
    let a = a0;
    for (const k of kids) {
      const span = ((a1 - a0) * (leaves.get(k.id) || 1)) / Math.max(1, leaves.get(id) || 1);
      const mid = a + span / 2;
      const depth = k.kind === "provider" ? maxDepth + 1 : Math.max(d + 1, k.depth ?? k.linkSteps ?? d + 1);
      const r = 40 + step * depth;
      pos.set(k.id, { xy: [CENTER[0] + r * 1.18 * Math.cos(mid), CENTER[1] + r * 0.92 * Math.sin(mid)], placed: true, ring: depth });
      place(k.id, a, a + span, depth, seen);
      a += span;
    }
  };
  place(origin.id, -Math.PI / 2, (3 * Math.PI) / 2, 0);
  return pos;
}

// A person's own situation. You are where you said, a named organisation is at its head office when one is on record,
// and everything else takes a free spot on land near what it belongs to, with room for its name. What you rely on goes
// to one side of you and who relies on you to the other: left and right, or above and below where one side is sea.
const COL = 84;
const ROW = 27;
const near = (a, b) => ((a[0] - b[0]) / 66) ** 2 + ((a[1] - b[1]) / 23) ** 2 < 1;
// Land is not enough for your own situation: a customer drawn in New Zealand or Timor would read as being there.
const [EAST, NORTH] = [project(154, -10)[0], project(154, -10)[1]];
const australian = (xy) => xy[0] <= EAST && xy[1] >= NORTH && onLand(xy);
// Which way "who relies on you" may lie from you, the plainest first.
const DIVIDES = [[1, 0], [0, 1], [1, 1], [1, -1], [1, 2], [1, -2], [2, 1], [2, -1], [-1, 1], [0, -1], [-1, 0]];
export function situationLayout(graph) {
  const pos = new Map();
  const you = graph.nodes.find((n) => n.you);
  // With no You, as for a what-if that did not run, each thing is where our records put it, and nowhere else.
  if (!you) {
    for (const { id, place } of graph.nodes) {
      const area = place?.lat == null && AREA[place?.area] ? place.area : null;
      pos.set(id, { xy: place?.lat != null ? onMap(place) : [...(area ? AREA[area] : CENTER)], placed: place?.lat != null || !!area, ...(area ? { area } : {}), overseas: place?.lat != null && place.country !== "Australia" });
    }
    return pos;
  }
  const p = you.place;
  const area = p?.lat == null && AREA[p?.area] ? p.area : null;
  const here = p?.lat != null ? onMap(p) : area ? [...AREA[area]] : [...CENTER];
  pos.set(you.id, { xy: [...here], placed: p?.lat != null || !!area, ...(area ? { area } : {}) });
  // Real positions first, so nothing is put on top of them.
  const held = graph.nodes.filter((n) => !n.you && n.place?.lat != null);
  for (const n of held) pos.set(n.id, { xy: onMap(n.place), placed: true, overseas: n.place.country !== "Australia" });
  relax(pos, graph);
  pos.get(you.id).xy = [...here];
  delete pos.get(you.id).home;

  const spots = [];
  for (let j = -18; j <= 18; j++)
    for (let i = -6; i <= 6; i++) {
      const xy = [here[0] + i * COL + (j % 2 ? COL / 2 : 0), here[1] + j * ROW];
      // Clear of you and your name, and on land.
      if (((xy[0] - here[0]) / 72) ** 2 + ((xy[1] - here[1]) / 36) ** 2 >= 1 && australian(xy) && ![...pos.values()].some((v) => near(v.xy, xy))) spots.push(xy);
    }
  const rest = graph.nodes.filter((n) => !pos.has(n.id));
  // What you rely on goes on one side of you and who relies on you on the other: left and right where there is land
  // for both, else above and below, else across a slant, as in a corner of the coast.
  const many = (sign) => rest.filter((n) => (n.side === "serves") === (sign === 1)).length;
  const lean = (s, d) => (s[0] - here[0]) * d[0] + (s[1] - here[1]) * d[1];
  const room = (d, sign) => spots.filter((s) => lean(s, d) * sign > 0 && Math.hypot(s[0] - here[0], s[1] - here[1]) < 340).length;
  const toward = DIVIDES.find((d) => room(d, -1) >= many(-1) && room(d, 1) >= many(1)) || DIVIDES[0];
  const wrong = (n, s) => (lean(s, toward) * (n.side === "serves" ? 1 : -1) <= 0 ? 600 : 0);
  const far = (a, b) => Math.hypot((a[0] - b[0]) / 1.6, a[1] - b[1]);
  const take = (n, cost) => {
    let best = -1;
    for (let i = 0; i < spots.length; i++) if (best < 0 || cost(spots[i]) < cost(spots[best])) best = i;
    const xy = best < 0 ? ashore([here[0] + (n.side === "serves" ? 90 : -90), here[1]]) : spots.splice(best, 1)[0];
    pos.set(n.id, { xy, placed: false });
  };
  // What you rely on and who relies on you, close to you. Then what is named under each, beyond and below it.
  // What could stop you first takes the nearest spot of all.
  for (const n of rest.filter((x) => !x.under).sort((a, b) => !!b.first - !!a.first)) take(n, (s) => far(s, here) + wrong(n, s));
  for (const n of rest.filter((x) => x.under)) {
    const at = pos.get(n.under)?.xy || here;
    take(n, (s) => far(s, at) + 0.35 * far(s, here) + wrong(n, s) / 2 + (s[1] < at[1] ? 14 : 0));
  }
  return pos;
}

/** A curved path from a to b that bows to one side, so parallel links stay apart. */
export function arc(a, b, seed = 0, bend = 0.18) {
  const [x1, y1] = a,
    [x2, y2] = b;
  const dx = x2 - x1,
    dy = y2 - y1;
  const d = Math.hypot(dx, dy) || 1;
  const s = (seed % 2 ? 1 : -1) * Math.min(Math.max(90, d * 0.12), d * bend);
  const cx = (x1 + x2) / 2 - (dy / d) * s,
    cy = (y1 + y2) / 2 + (dx / d) * s;
  return `M${x1.toFixed(1)},${y1.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
}
// The point at t along that same arc, and the tangent angle in degrees: mid-arc arrowheads line up with the curve.
export function arcPoint(a, b, seed = 0, bend = 0.18, t = 0.5) {
  const [x1, y1] = a,
    [x2, y2] = b;
  const dx = x2 - x1,
    dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  if (!d) return { x: x1, y: y1, angle: 0 };
  const s = (seed % 2 ? 1 : -1) * Math.min(Math.max(90, d * 0.12), d * bend);
  const cx = (x1 + x2) / 2 - (dy / d) * s,
    cy = (y1 + y2) / 2 + (dx / d) * s;
  const u = 1 - t;
  const x = u * u * x1 + 2 * u * t * cx + t * t * x2;
  const y = u * u * y1 + 2 * u * t * cy + t * t * y2;
  const tx = 2 * u * (cx - x1) + 2 * t * (x2 - cx);
  const ty = 2 * u * (cy - y1) + 2 * t * (y2 - cy);
  return { x, y, angle: (Math.atan2(ty, tx) * 180) / Math.PI };
}
export { hash };

/** Which names to hide so none is drawn over another. `boxes` are what is on screen, the most important first: a name
 *  that runs into one already kept is hidden. Touching by a pixel or two is not running into it. */
export function crowded(boxes) {
  const kept = [];
  const hide = [];
  boxes.forEach((a, i) => {
    const hit = kept.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3);
    if (hit) hide.push(i);
    else kept.push(a);
  });
  return hide;
}
