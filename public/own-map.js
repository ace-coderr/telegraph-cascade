// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// Your own situation as a picture: you in the middle, what you rely on to your left, who relies on you to your right.
// It is pinned to where you are and keeps its size on the screen, so the map moves and zooms beneath it and nothing in
// it reads as being at a place it is not. This file says where each part goes and what it looks like; stage.js moves it.
import { svg, icon } from "./ui.js";

const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const MOST = 6;
const isOrg = (n) => !n.you && !n.cls;
// The most important one takes the middle row, straight across from you, and the others fill in around it.
function rows(list, count = list.length) {
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => Math.abs(a - (count - 1) / 2) - Math.abs(b - (count - 1) / 2) || a - b);
  const first = list.find((n) => n.first);
  if (!first) return list;
  const rest = list.filter((n) => n !== first);
  const out = [];
  out[order[0]] = first;
  for (let i = 0; i < count; i++) if (!out[i]) out[i] = rest.shift();
  return out;
}

/** Where every part goes, in screen pixels from you, for the `w` by `h` space there is. */
export function ownFrame(graph, w, h) {
  const at = new Map([["me:you", [0, 0]]]);
  const parts = graph.nodes.filter((n) => n.cls && !n.you);
  const serves = parts.filter((n) => n.side === "serves");
  const orgs = graph.nodes.filter(isOrg);
  const small = w < 640 || h < 420;
  // A phone shows six at most, so they can be read: what could stop you first, then anything with a mark, then the rest
  // in order. The panel below lists them all.
  const weight = (n) => (n.first ? 3 : n.reading?.bad ? 2 : n.record === "hit" ? 1 : 0);
  const every = parts.filter((n) => n.side === "needs");
  const needs = small && every.length > MOST ? [...every].sort((a, b) => weight(b) - weight(a)).slice(0, MOST) : every;
  // A list someone typed is one line of each kind, so the names are what there is to see, on a phone too.
  const list = needs.length <= 1 && serves.length <= 1 && orgs.length > 0;
  const plates = [];
  let named, r, two, left, right, head, half, tags = false;

  if (small) {
    const wide = Math.min(w, 560);
    head = 30;
    const space = h - head;
    const cols = needs.length > 3 ? 2 : 1;
    named = list;
    two = false;
    r = 16;
    const step = wide / (list ? 5 : cols + 2);
    half = Math.min(step / 2, 52);
    const each = Math.ceil(needs.length / cols);
    // The column beside you is filled first, and holds what could stop you first.
    const near = [...needs].sort((a, b) => !!b.first - !!a.first);
    for (let c = 0; c < cols; c++) {
      const col = rows(near.slice(c * each, (c + 1) * each));
      const pitch = Math.min(84, space / Math.max(1, each));
      r = Math.max(12, Math.min(r, (pitch - 16) / 2));
      col.forEach((n, i) => at.set(n.id, [-step * (c + 1), (i - (col.length - 1) / 2) * pitch]));
    }
    const pitch = Math.min(84, space / Math.max(1, serves.length));
    r = Math.max(12, Math.min(r, (pitch - 16) / 2));
    rows(serves).forEach((n, i) => at.set(n.id, [step, (i - (serves.length - 1) / 2) * pitch]));
    left = step * ((list ? 2 : cols) + 0.5);
    right = step * (list ? 2.5 : 1.5);
    if (list) names(-step - 26, -1, space, 13);
    if (list) names(step + 26, 1, space, 13);
  } else {
    head = 40;
    const space = h - head;
    const pitch = Math.min(106, space / Math.max(1, needs.length, serves.length));
    // Two lines of words and the mark above the first one need this much; with less, the names alone are shown.
    two = pitch >= 102;
    tags = pitch >= 80;
    r = two ? 23 : Math.max(12, Math.min(17, (pitch - 22) / 2));
    half = 96;
    const x = Math.min(250, Math.max(half + 62, w * 0.27));
    named = orgs.length > 0 && w >= x * 2 + half * 2 + 150;
    for (const [col, sign] of [[needs, -1], [serves, 1]]) rows(col).forEach((n, i) => at.set(n.id, [sign * x, (i - (col.length - 1) / 2) * pitch]));
    const beyond = (side) => (named && orgs.some((n) => n.side === side) ? 190 : 0);
    left = x + half + beyond("needs");
    right = x + half + beyond("serves");
    if (named) {
      names(-x - half - 16, -1, space, 23);
      names(x + half + 16, 1, space, 23);
    }
  }
  // Names go in a list on the outer side, in the order of what they are named for.
  function names(x, sign, space, chars) {
    const side = sign < 0 ? "needs" : "serves";
    const y = (n) => at.get(n.under)?.[1] ?? at.get(graph.nodes.find((o) => o.id === n.under)?.under)?.[1] ?? 0;
    const own = orgs.filter((n) => n.side === side && n.step !== 3).sort((a, b) => y(a) - y(b));
    // A recorded incident is written under the company it is linked through.
    const lines = own.flatMap((o) => [o, ...orgs.filter((n) => n.step === 3 && n.under === o.id)]);
    const pitch = Math.min(38, space / Math.max(1, lines.length));
    lines.forEach((n, i) => {
      at.set(n.id, [x, (i - (lines.length - 1) / 2) * pitch]);
      n.room = chars;
    });
  }
  // A soft panel behind each side, with its heading, so the two are told apart at a glance.
  const plate = (list, title, cls) => {
    const p = list.map((n) => at.get(n.id)).filter(Boolean);
    if (!p.length) return;
    const wide = small ? half - 2 : half;
    const xs = p.map((q) => q[0]);
    const ys = p.map((q) => q[1]);
    const top = Math.min(...ys) - r - (small ? 5 : 12) - (small ? 18 : 24);
    const foot = Math.max(...ys) + r + (two ? 40 : small ? 20 : 25);
    plates.push({ x: Math.min(...xs) - wide, y: top, w: Math.max(...xs) - Math.min(...xs) + wide * 2, h: foot - top, title, cls });
  };
  const typed = graph.links.some((l) => l.typed);
  if (graph.asking) {
    // While it is being asked both sides are open and empty, so it is plain that something is coming.
    const x = small ? Math.min(w, 560) / 4 : Math.min(250, w * 0.27);
    const gap = small ? 52 : 92;
    const ghosts = [[-x, -gap], [-x, 0], [-x, gap], [x, -gap / 2], [x, gap / 2]];
    return { at, small, r: small ? 16 : 23, two: false, named: false, plates: [], ghosts, shift: [0, 0], sig: `ask${small}` };
  }
  plate(needs, typed ? "You buy from" : needs.length < every.length ? `You rely on (${needs.length} of ${every.length})` : "You rely on", "needs");
  plate(serves, typed ? "You sell to" : "Rely on you", "serves");
  const tops = plates.map((p) => p.y);
  const feet = plates.map((p) => p.y + p.h);
  const [top, foot] = plates.length ? [Math.min(...tops, -r - 12), Math.max(...feet, r + 40)] : [0, 0];
  return { at, small, r, two, tags, named, plates, ghosts: [], shift: plates.length ? [(left - right) / 2, -(top + foot) / 2] : [0, 0], sig: `${small}${named}${Math.round(r)}${two}${tags}` };
}

/** One part: a picture in a disc, its name under it, and marks for what is known now. */
export function ownNode(n, frame) {
  const { small, r: size, two } = frame;
  const glyph = svg("g", { class: "glyph" });
  const text = (x, y, anchor, ...lines) => {
    const t = svg("text", { class: "label", x, y, "text-anchor": anchor });
    lines.filter(Boolean).forEach(([cls, words], i) => t.append(svg("tspan", { class: cls, x, ...(i ? { dy: "1.28em" } : {}) }, `${words} `)));
    return t;
  };
  if (isOrg(n)) {
    // A named company: a small dot and its name, written away from the middle.
    const sign = n.side === "serves" ? 1 : -1;
    const r = n.depth === 0 ? 6.5 : 5;
    glyph.append(svg("circle", { r: 13, class: "hit" }), svg("circle", { r, class: "dot" }));
    glyph.append(text(sign * (r + 6), n.tag ? -2 : 4, sign > 0 ? "start" : "end", ["name", cut(n.name, n.room || 20)], n.tag && !small ? ["tag", n.tag] : null));
    return glyph;
  }
  const r = n.you ? size + (small ? 3 : 6) : size;
  if (n.you || n.first) glyph.append(svg("circle", { r: r + (small ? 4 : 6), class: "mark" }));
  glyph.append(svg("circle", { r: r + 7, class: "hit" }), svg("circle", { r, class: "dot" }));
  const pic = icon(n.icon, Math.round(r * 1.12));
  pic.setAttribute("x", -r * 0.56);
  pic.setAttribute("y", -r * 0.56);
  pic.classList.add("pic");
  glyph.append(pic);
  // Shown when this stops: a line struck through the picture.
  const d = r * 0.72;
  glyph.append(svg("path", { d: `M${-d},${-d} L${d},${d}`, class: "struck" }));
  const mark = (cls, path, x) => glyph.append(svg("g", { class: `pip ${cls}`, transform: `translate(${x * r * 0.76} ${-r * 0.76})` }, svg("circle", { r: small ? 6 : 7.5 }), svg("path", { d: path })));
  if (n.reading) mark(n.reading.bad ? "bad" : "good", n.reading.bad ? "M0,-3.4 V0.8 M0,3.3 V3.4" : "M-3,0.2 L-0.8,2.4 L3,-2.2", 1);
  if (n.record) mark(n.record, "M0,-3.4 V0.8 M0,3.3 V3.4", -1);
  const under = r + (small ? 13 : 18);
  if (n.you) glyph.append(text(0, under + (small ? 2 : 4), "middle", ["name", small ? "You" : n.name], small ? (n.short ? ["what", n.short] : null) : n.reading ? [`what ${n.reading.bad ? "bad" : "good"}`, capital(n.reading.text)] : null));
  else glyph.append(text(0, under, "middle", ["name", small ? n.short : n.name], two ? (n.reading ? [`what ${n.reading.bad ? "bad" : "good"}`, n.reading.text] : n.what ? ["what", cut(n.what, 27)] : null) : null));
  if (n.tag && frame.tags) glyph.lastChild.append(svg("tspan", { class: "tag", x: 0, y: -(r + 11) }, n.tag));
  return glyph;
}
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** The panels behind the two sides, and the empty places shown while an answer is on its way. */
export function ownPlates(frame) {
  return [
    ...frame.plates.flatMap((p) => [
      svg("rect", { x: p.x, y: p.y, width: p.w, height: p.h, rx: frame.small ? 12 : 18, class: `own-plate ${p.cls}` }),
      svg("text", { x: p.x + p.w / 2, y: p.y + (frame.small ? 14 : 22), "text-anchor": "middle", class: `own-title ${p.cls}` }, p.title),
    ]),
    ...frame.ghosts.map(([x, y], i) => {
      const c = svg("circle", { cx: x, cy: y, r: frame.r, class: "own-ghost" });
      c.style.setProperty("--i", i);
      return c;
    }),
  ];
}

/** A line from left to right that leaves and arrives level, so many of them fan out without crossing a name. */
export function ownPath([x1, y1], [x2, y2]) {
  const f = (v) => v.toFixed(1);
  // Two names in the one list: a small bow beside it.
  if (Math.abs(x1 - x2) < 0.01) {
    const out = x1 + Math.min(14, Math.abs(y2 - y1) * 0.3);
    return `M${f(x1)},${f(y1)} C${f(out)},${f(y1)} ${f(out)},${f(y2)} ${f(x2)},${f(y2)}`;
  }
  const m = (x1 + x2) / 2;
  return `M${f(x1)},${f(y1)} C${f(m)},${f(y1)} ${f(m)},${f(y2)} ${f(x2)},${f(y2)}`;
}

const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
/** What the map says in words for one part: what stops, what that does to you, and who feels it after you. */
export function ownWords(graph, id, { rest = false } = {}) {
  const n = graph.nodes.find((x) => x.id === id);
  if (!n) return null;
  if (n.you) return { title: n.name, text: [n.reading && `${capital(n.reading.text)}.`, n.aria].filter(Boolean).join(" "), then: "", note: "" };
  if (isOrg(n)) return { title: n.name, text: n.aria, then: "", note: "" };
  const ai = n.by === "ai";
  const note = ai ? "Suggested by AI, not checked." : "";
  if (n.side === "serves") return { title: "If you stopped", text: n.loss ? `${n.name}: ${lower(n.loss)}.` : `${n.name} would feel it.`, then: "", note };
  if (!ai) return { title: n.name, text: "The companies you typed.", then: "", note: "" };
  const after = graph.nodes.filter((x) => x.side === "serves" && x.cls && x.loss);
  const live = rest && !n.reading?.bad ? "Press any icon to see what follows if it stops." : n.reading ? `${n.reading.text}${n.icon === "bolt" ? " in your state" : ""}.` : "";
  const thing = lower(n.what || n.name);
  // At rest it says what could stop you first; once pressed, or while it plays, what follows if that part stops.
  return { title: rest ? `Could stop you first: ${thing}` : `If ${thing} stopped`, text: n.loss ? `${rest ? "If it stopped: " + lower(n.loss) : capital(n.loss)}.` : "You would feel it.", then: after[0] ? `Then ${lower(after[0].name)}: ${lower(after[0].loss)}.` : "", note, live };
}
