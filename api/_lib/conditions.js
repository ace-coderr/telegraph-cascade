// SPDX-License-Identifier: Apache-2.0
// How a power grid region stands now: its wholesale price (#6895) and the storm risk in its capital (#7066, with #7692 as a second reading near a person). Shown beside
// a simulated loss of supply and never used to decide who is exposed: neither says that supply will fail.
// The simulation itself is free. These two are paid for, so each answer is kept in private storage and shared by every
// server until it is old, with the time it was read. When today's paid calls are used up they are left out, and the
// result says so. A storm forecast only looks ahead, so it never goes into a saved map or Replay.
import { ask } from "./telegraph.js";
import { MINERS, readGridPrice, readSecondStorm, readStorm } from "./capabilities.js";
import { GRID_NAMES, GRID_REGIONS, capitalOf } from "./grid.js";
import { readState, updateShared } from "./blob.js";
import { COST, WRITES, withBudget } from "./budget.js";

const HOURS = 48;
const HOUR = 3_600_000;
// How long an answer is used before it is asked for again, and how old it may be when it cannot be asked for.
const FRESH = { price: HOUR, storm: 3 * HOUR, second: 3 * HOUR };
const OLDEST = 6 * HOUR;
// A failed answer is remembered this long, so pressing again does not pay for the same failure.
const RETRY = 10 * 60_000;

const memory = new Map();
const file = (region) => `cascade/conditions/${region}.json`;
async function load(region, env) {
  if (!env.BLOB_READ_WRITE_TOKEN) return memory.get(region) || {};
  return (await readState(file(region)).catch(() => null)) || {};
}
async function keep(region, found, failed, env) {
  if (!Object.keys(found).length && !Object.keys(failed).length) return;
  const add = (state) => {
    Object.assign(state, found);
    if (Object.keys(failed).length) state.failed = { ...state.failed, ...failed };
    return state;
  };
  if (!env.BLOB_READ_WRITE_TOKEN) return void memory.set(region, add({ ...memory.get(region) }));
  await updateShared(file(region), (state) => void add(state) ?? null, () => ({}), 3).catch(() => {});
}
export const forget = () => memory.clear();

// Only what a place has: every place has a storm risk, and those on the national grid also have a wholesale price.
function questions({ city, state, region }, withSecond) {
  return {
    ...(region && { price: [MINERS.gridPrice, { node_or_zone: region }, `What is the wholesale electricity price in ${GRID_NAMES[region]} now?`, (data) => readGridPrice(data, region)] }),
    storm: [MINERS.storm, { location: `${city}, ${state}`, window_hours: HOURS }, `What is the storm risk in ${city} over the next ${HOURS} hours?`, readStorm],
    // The state is written out: short forms such as "SA" and "WA" also name places outside Australia.
    ...(withSecond && { second: [MINERS.stormSecond, { location: `${city}, ${STATE_NAMES[state]}`, window_hours: HOURS }, `What is the storm risk in ${city} over the next ${HOURS} hours?`, readSecondStorm] }),
  };
}

// Two people asking about one place at the same moment share one reading.
const reading = new Map();
function look(place, key, env, options, now) {
  // A look that may not pay is never handed to someone whose look may.
  const share = [key, options.keptOnly && "kept", options.second && "second"].filter(Boolean).join("|");
  if (!reading.has(share)) reading.set(share, read(place, key, env, options, now).finally(() => reading.delete(share)));
  return reading.get(share);
}

/** Both answers for one place, kept or asked for. `key` names the file they are kept in. */
async function read(place, key, env, options, now) {
  const asks = questions(place, options.second);
  const saved = await load(key, env);
  const age = (k) => now - Date.parse(saved[k]?.readAt || 0);
  const failedLately = (k) => now - Date.parse(saved.failed?.[k] || 0) < RETRY;
  // `keptOnly`: what is saved is shown and nothing is asked, so nothing is paid and no run is used.
  const due = options.keptOnly ? [] : Object.keys(asks).filter((k) => !(age(k) < FRESH[k]) && !failedLately(k));
  const found = {};
  const failed = {};
  const calls = [];
  let limited = null;
  if (due.length) {
    const askThem = () =>
      Promise.all(due.map(async (k) => {
        const [miner, payload, question, readAnswer] = asks[k];
        const r = await ask(miner, payload, { question, env, timeout: 20_000, useCache: false });
        const value = r.ok ? readAnswer(r.data) : null;
        calls.push(r.provenance);
        if (value) found[k] = { value, readAt: new Date().toISOString(), call: r.provenance };
        else failed[k] = new Date(now).toISOString();
      }));
    // Inside a request that has already set money aside for this, no second run is counted.
    const done = await (options.within ? askThem().then(() => ({ ran: true })) : withBudget(options.second ? COST.nearby : COST.conditions, askThem, env, { ...options, writes: WRITES.conditions }))
      .catch(() => ({ ran: false, message: "The check could not be made." }));
    if (!done.ran) limited = done.message;
    await keep(key, found, failed, env);
  }
  const shown = (k) => {
    if (found[k]) return { ...found[k].value, readAt: found[k].readAt };
    if (!asks[k] || !(age(k) < OLDEST)) return null;
    if (saved[k].call) calls.push({ ...saved[k].call, cached: true });
    return { ...saved[k].value, readAt: saved[k].readAt };
  };
  return { price: shown("price"), storm: shown("storm"), second: shown("second"), calls, limited };
}

/** Adds `now` to a simulated grid loss. Never throws and never holds the simulation back. */
export async function addConditions(graph, env = process.env, options = {}, now = Date.now()) {
  const region = /^grid:(\w+)$/.exec(graph.target?.id || "")?.[1].toUpperCase();
  if (!GRID_NAMES[region]) return graph;
  const { city, state } = capitalOf(region);
  const { price, storm, calls, limited } = await look({ city, state, region }, region, env, options, now);
  graph.calls.push(...calls);
  graph.stats.calls = graph.calls.length;
  graph.now = { city, hours: HOURS, price, storm, note: "These describe the region at the time each was read. They do not change the simulation." };
  if (options.keptOnly && !price && !storm) graph.openQuestions.push("The electricity price and storm risk now: not checked, so that this example costs nothing. The simulation does not need them.");
  else if (limited && !price && !storm) graph.openQuestions.push("The electricity price and storm risk now: not checked, because today's paid calls are used up or paused. The simulation does not need them.");
  else {
    if (!price) graph.openQuestions.push(`The electricity price in ${GRID_NAMES[region]} now: no usable answer, so none is shown.`);
    if (!storm) graph.openQuestions.push(`Storm risk in ${city}: no usable answer, so it is unknown, not low.`);
  }
  return graph;
}

const STATE_NAMES = { NSW: "New South Wales", VIC: "Victoria", QLD: "Queensland", WA: "Western Australia", SA: "South Australia", TAS: "Tasmania", ACT: "Australian Capital Territory", NT: "Northern Territory" };

// The places a person can be shown the risk for: a town they named, or else their state's capital. The list is fixed, so
// the number of paid calls is too.
const TOWNS = { NSW: ["Sydney", "Newcastle", "Wollongong", "Dubbo"], VIC: ["Melbourne", "Geelong", "Ballarat", "Bendigo"], QLD: ["Brisbane", "Cairns", "Townsville", "Gold Coast", "Toowoomba"], WA: ["Perth", "Bunbury", "Albany", "Kalgoorlie"], SA: ["Adelaide", "Mount Gambier"], TAS: ["Hobart", "Launceston"], ACT: ["Canberra"], NT: ["Darwin", "Alice Springs"] };
// Quincybob's approach, from pull request #27: the town is picked out of what a person wrote where their words already
// are, so only the state and a town from this list ever go into a web address.
// Said beside a place, these mark where someone is, or where their goods come from or go.
const HOME = /\b(?:live|based|located|situated|work|run|own|manage|operate|i(?: a|')m|we(?: a|')re|(?:my|our|the) (?:\w+ )?(?:shop|store|garage|salon|cafe|clinic|farm|office|business|bakery|factory|restaurant|pharmacy|practice|studio|workshop|stall|stand|school|hotel|home|house|yard|site))\b/i;
const AWAY = /\b(?:buy|get|order|orders|source|import|supplier|suppliers|wholesaler|warehouse|depot|sends?|comes?|arrives?|ship|ships|export|exports|customers|parts|stock|goods|brother|sister|friend|partner)\b/i;
/** How likely a place named in `text` is where the person is, lowest first: "my shop is in Cairns", then "in Cairns", then a bare
 * "Cairns", then "from Brisbane". A tie goes to the one written first. Infinity when it is not named. */
export function nearness(text, name, flags = "gi") {
  const at = [...String(text || "").matchAll(new RegExp(`\\b${name}\\b`, flags))].map((m) => {
    // Only the words since the last break belong to this place.
    const before = m.input.slice(0, m.index).split(/[,.;:]|\b(?:and|but|while|though)\b/i).at(-1);
    const moved = /\b(?:from|to|via|through)\s+(?:the\s+)?$/i.test(before) && !/\b(?:am|i'm|work|working|trade|operate) from\s+(?:the\s+)?$/i.test(before);
    const inside = /\b(?:in|at|near|around|outside|from)\s+(?:the\s+|regional\s+)?$/i.test(before);
    const how = moved ? 4 : inside && HOME.test(before) ? 0 : inside && !AWAY.test(before) ? 1 : AWAY.test(before) ? 3 : 2;
    return how * 1e6 + m.index;
  });
  return Math.min(Infinity, ...at);
}
/** The town from the list above where `text` says the person is, or null. */
export function townIn(state, text = "") {
  if (!Object.hasOwn(TOWNS, state)) return null;
  const [best] = TOWNS[state].map((t) => ({ t, at: nearness(text, t) })).filter((x) => x.at < Infinity).sort((a, b) => a.at - b.at);
  return best?.t || null;
}
/** The storm risk, and the grid price where there is one, for a person in `state` and, if they named one, `town`. */
export async function nearby(state, town = "", env = process.env, options = {}, now = Date.now()) {
  if (!Object.hasOwn(TOWNS, state)) return null;
  const named = townIn(state, town);
  const city = named || TOWNS[state][0];
  const region = GRID_REGIONS[state] || null;
  // A capital shares the answers kept for its grid region, so a simulation and a visitor do not both pay.
  const key = region && capitalOf(region).city === city ? region : `${state}-${city.replace(/\W+/g, "-")}`;
  const { price, storm, second, calls, limited } = await look({ city, state, region }, key, env, { ...options, second: true }, now);
  return { state, city, named: !!named, region: region && GRID_NAMES[region], hours: HOURS, price, storm, second, limited: !!limited && !price && !storm, ...(options.keptOnly && !storm ? { unasked: true } : {}), calls };
}
