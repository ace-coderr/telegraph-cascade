// SPDX-License-Identifier: Apache-2.0
// What to watch and do next, for a person's own situation. Offline: both miners are stand-ins and nothing is paid.
import test from "node:test";
import assert from "node:assert/strict";
import { nextSteps, tell, follow, watchWords, capitalNote, inShort, nearShort, howSoon } from "../public/next.js";
import { nearby, forget } from "../api/_lib/conditions.js";
import { combine, readAnswer } from "../api/_lib/situation.js";
import { loadCascades } from "../api/_lib/detonate.js";
import handler from "../api/situation.js";

const need = (kind, what, who = [], behind = "") => ({ kind, what, who, behind, if_lost: "l" });
const said = (needs, serves = []) => readAnswer({ answer: JSON.stringify({ needs, serves, ask: [] }) });
const result = (about, states, ...answers) => ({ about, states, answers: [], ...combine(answers.map((read, i) => ({ miner: `M${i + 1}`, read })), loadCascades()) });
const stall = result("I sell strawberries at a roadside stand", ["SA"],
  said([need("supplies", "Strawberries", [], "farms, water, transport"), need("payments", "Card reader", [], "internet, banks"), need("connection", "Mobile internet"), need("weather", "Dry days")], [need("customers", "Passing drivers")]),
  said([need("connection", "Phone signal"), need("rules", "Council permit")]));

let price, storm, asked;
test.beforeEach(() => ((price = "101.96 AUD/MWh"), (storm = "LOW"), (asked = []), forget()));
const reply = (x) => new Response(JSON.stringify(x), { status: x ? 200 : 502, headers: { "content-type": "application/json" } });
globalThis.fetch = async (u) => {
  const q = new URL(String(u));
  if (/power-price|storm-alert/.test(q.pathname)) asked.push(q.searchParams.get("node_or_zone") || q.searchParams.get("location"));
  if (q.pathname === "/api/power-price") return reply(price && { node_or_zone: q.searchParams.get("node_or_zone"), interval_start: "2026-12-28T12:00:00Z", original_price: price, source_url: "https://nemweb.com.au/x" });
  if (q.pathname === "/v1/storm/alert") return (second.push(q.searchParams.get("location")), reply({ answer: "x", location: "x", risk_level: "moderate", peak_gust_kmh: 62.1, window: "a to b" }));
  if (q.pathname === "/api/storm-alert") return reply(storm && { answer: "x", location: "x", risk_level: storm, peak_gust_kmh: 91.6, window: "a to b" });
  throw Error("offline");
};

const second = [];
test("a second forecast is read beside the first, asked with the state written out", async () => {
  forget();
  second.length = 0;
  const now = await nearby("SA", "a stand", {});
  assert.deepEqual(second, ["Adelaide, South Australia"]);
  assert.equal(now.second.level, "MODERATE");
  assert.match(watchWords(now).second.text, /Storm Rider: moderate, with gusts up to 62 km\/h\. It is not an official warning\./);
});

test("the steps come from this person's list: what other things lean on first, three at most, each with its reason", () => {
  const s = nextSteps(stall);
  assert.equal(s.length, 3);
  assert.equal(s[0].kind, "connection");
  assert.match(s[0].why, /payments and banking leans on it too/);
  assert.equal(nextSteps(result("x", [], said([need("rules", "Licence")]))).length, 1);
  assert.deepEqual(nextSteps(result("x", [], said([], [need("customers", "Locals")]))), []);
});
test("something on record comes before everything else, and a link that nobody confirmed does not count", () => {
  const s = nextSteps(result("shop", [], said([need("connection", "Internet"), need("payments", "Bank", ["National Australia Bank"], "internet")])));
  assert.equal(s[0].kind, "payments");
  assert.match(s[0].why, /National Australia Bank was where an incident on record began, and you may rely on it/);
});
test("who to tell is people, whatever words the miners used", () => {
  assert.equal(tell(stall), "Decide how you would reach your customers if you had to stop.");
  assert.equal(tell(result("cafe", [], said([], [need("customers", "Coffee and food"), need("community", "Meeting place")]))), "Decide how you would reach your customers and the people who depend on you if you had to stop.");
  assert.equal(tell(result("x", [], said([need("power", "Fridge")]))), null);
});
test("official pages fit the list, and are official addresses", () => {
  assert.deepEqual(follow(stall).map((x) => x.name), ["Bureau of Meteorology", "Australian Cyber Security Centre", "Scamwatch", "Food Standards Australia New Zealand"]);
  assert.deepEqual(follow(result("I drive a truck", ["QLD"], said([need("transport", "Highway")]))).map((x) => x.name), ["Bureau of Meteorology", "QLDTraffic"]);
  for (const f of follow(stall)) assert.match(new URL(f.url).hostname, /\.gov\.au$/);
});
test("a town they named is used, or else the capital, and it says which", async () => {
  const a = await nearby("SA", "I run a cafe in Mount Gambier", {});
  assert.deepEqual([a.city, a.named, a.region, a.price.audPerMwh], ["Mount Gambier", true, "South Australia", 101.96]);
  assert.deepEqual(asked.sort(), ["Mount Gambier, SA", "SA1"]);
  const b = await nearby("SA", "a stand", {});
  assert.deepEqual([b.city, b.named], ["Adelaide", false]);
  assert.match(watchWords(b).storm.text, /^You gave a state, so Adelaide, its capital, was checked\. Storm risk there: low/);
  assert.match(watchWords(b, "I run a bakery in Port Lincoln").storm.text, /^We can't place your exact town, so Adelaide, the state capital, was checked instead\. Storm risk there: low/);
  asked = [];
  await nearby("SA", "another shop", {});
  assert.deepEqual(asked, [], "the next person in the same place does not pay again");
});
test("Western Australia and the Northern Territory get the storm risk and no grid price", async () => {
  for (const [state, city] of [["WA", "Perth"], ["NT", "Darwin"]]) {
    asked = [];
    const r = await nearby(state, "", {});
    assert.deepEqual([r.price, r.region, r.storm.level, asked], [null, null, "LOW", [`${city}, ${state}`]]);
  }
  assert.equal((await nearby("ACT", "", {})).city, "Canberra");
  assert.equal(await nearby("toString", "", {}), null);
});
test("the readings are in local time and in the unit on a bill", () => {
  const at = (state, audPerMwh, readAt = "2026-12-28T19:24:00Z") => watchWords({ state, city: "X", named: true, region: "Y", hours: 48, price: { audPerMwh, readAt }, storm: { level: "MODERATE", gustKmh: 70, readAt } });
  assert.equal(at("SA", 41.773).storm.text, "Storm risk in X: moderate, with gusts up to 70 km/h, for the 48 hours from 5:54 am on 29 Dec, local time.");
  assert.match(at("SA", 41.773).price.text, /^Wholesale electricity in Y: about 4\.2 cents per kilowatt hour \(kWh\)\./);
  assert.equal(at("QLD", 1).price.read, "Read at 5:24 am on 29 Dec, local time.");
  assert.match(at("SA", 41, "2026-07-01T00:00:00Z").price.read, /9:30 am on 1 Jul/, "no daylight saving in winter");
  assert.match(at("NSW", -30).price.text, /about minus 3 cents/);
  assert.match(at("NSW", 17500).price.text, /about A\$17\.50 per/);
});
test("a high risk asks for action, and no answer is unknown, never low", async () => {
  storm = "HIGH";
  assert.equal(watchWords(await nearby("VIC", "", {})).storm.act, true);
  [storm, price] = [null, null];
  forget();
  const w = watchWords(await nearby("VIC", "", {}));
  assert.deepEqual([w.storm, w.price], [null, null]);
  assert.match(w.note, /unknown, not low/);
  assert.match(watchWords(null).note, /unknown, not low/);
  const used = await nearby("VIC", "", { TELEGRAPH_API_KEY: "tgk_" + "x".repeat(24), CASCADE_DAILY_LIMIT_USD: "0.01", CASCADE_JOB_RESERVE_USD: "0" });
  assert.match(watchWords(used).note, /not checked|unknown, not low/);
});
test("the address answers for a state and refuses anything else", async () => {
  const get = async (url) => {
    let status, body;
    await handler({ method: "GET", url, headers: {} }, { setHeader() {}, end: (b) => (body = JSON.parse(b)), set statusCode(v) { status = v; }, get statusCode() { return status; } });
    return [status, body];
  };
  assert.equal((await get("/api/situation?near=sa"))[1].now.city, "Adelaide");
  assert.equal((await get("/api/situation?near=Texas"))[0], 400);
  assert.match((await get("/api/situation"))[1].usage, /POST/);
});

test("a capital that was checked is never called the closest place, and a town is told from a state", () => {
  const town = "We can't place your exact town, so Perth, the state capital, was checked instead.";
  const state = "You gave a state, so Perth, its capital, was checked.";
  for (const words of ["I grow wine grapes in Margaret River", "i grow grapes in margaret river", "I fish near the Abrolhos. WA", "Broome, WA. I drive a tour bus"])
    assert.equal(capitalNote("Perth", "WA", words), town, words);
  for (const words of ["I sell strawberries at a roadside stand in Western Australia", "I am a nurse. WA", "I work in hospitals in WA", "My harvest is in December in regional WA", "i teach in schools in wa"])
    assert.equal(capitalNote("Perth", "WA", words), state, words);
  assert.equal(capitalNote("Darwin", "NT", "I drive trucks in the NT"), "You gave a territory, so Darwin, its capital, was checked.");
});
test("the short answer is what the AI services say bites soonest, and otherwise the top step below", () => {
  const lost = (kind, if_lost, who = []) => ({ ...need(kind, "x", who), if_lost });
  const care = inShort(result("aged care home", [], said([lost("supplies", "residents miss doses the next day"), lost("people", "residents miss care within hours"), lost("power", "oxygen and lifts fail immediately")])));
  assert.deepEqual([care.kind, care.loss], ["power", "oxygen and lifts fail immediately"]);
  assert.match(care.do, /List what stops without electricity/);
  assert.match(care.why, /It says you would feel this one soonest/);
  // No time given: the first step of the list below, with its reason.
  const [first] = nextSteps(stall);
  const s = inShort(stall);
  assert.deepEqual([s.kind, s.do, s.why], [first.kind, first.do, first.why]);
  assert.equal(inShort(result("x", [], said([], [need("customers", "Locals")]))), null);
});
test("how soon is read from plain words, the earliest time first", () => {
  for (const [words, hours] of [["coffee stops at once and milk spoils within hours", 0], ["within 30 minutes", 0.5], ["delays within an hour", 1], ["care is missed within hours", 3], ["sales drop the same day", 12], ["no coffee by the next morning", 24], ["trucks stop within 2 days", 48], ["orders cancelled within days", 72], ["cancelled within a week", 168], ["shelves run low in 6 to 8 weeks", 1008], ["must stop trading", Infinity], ["", Infinity], ["opens every day", Infinity]])
    assert.equal(howSoon(words), hours, words);
});
test("near you: a high risk asks for action, and anything not checked is said to be unknown", async () => {
  storm = "HIGH";
  const high = nearShort("SA", await nearby("SA", "I run a cafe in Mount Gambier", {}));
  assert.equal(high.act, true);
  assert.match(high.lines[0], /^Storm risk in Mount Gambier is high, with gusts up to \d+(\.\d+)? km\/h\.$/);
  forget();
  storm = "LOW";
  const low = nearShort("SA", await nearby("SA", "a stand", {}));
  assert.equal(low.act, false);
  assert.match(low.read, /^Checked at .*local time\.$/);
  assert.match(low.lines[0], /^Storm risk in Adelaide, the state capital, is low\.$/);
  assert.deepEqual(nearShort("SA", null).lines, ["Storm risk near you could not be checked, so it is unknown, not low."]);
  assert.match(nearShort(undefined, null).lines[0], /You have not said where you are/);
  const grid = (supplyLost, events = []) => ({ window: null, regions: [{ name: "Tasmania", supplyLost, events }], notCovered: [] });
  assert.equal(nearShort("TAS", null, grid(false)).lines[1], "No loss of power supply was reported in Tasmania in the last 24 hours.");
  assert.equal(nearShort("TAS", null, grid(true, [{ supplyLost: true }])).lines[1], "A loss of power supply was reported in Tasmania in the last 24 hours.");
  // An unreadable notice is neither good nor bad news.
  assert.equal(nearShort("TAS", null, grid(null)).lines.length, 1);
});

test("the short answer names the thing itself, from the same item as what happens if it stopped", () => {
  const item = (what, ifLost, miner = "A") => ({ miner, what, ifLost, behind: "" });
  const need = (kind, label, ...items) => ({ kind, label, said: items, names: [] });
  const of = (...needs) => inShort({ needs });
  // Two answers name different things in one group: the one that bites soonest is shown, with its own words.
  const a = of(need("equipment", "Equipment and premises", item("delivery van", "jobs slip within a week"), item("coffee machine", "no coffee, so the shop shuts the same day", "B")));
  assert.deepEqual([a.what, a.loss, a.label], ["coffee machine", "no coffee, so the shop shuts the same day", "Equipment and premises"]);
  // Nothing says how soon: still one item for both.
  const b = of(need("equipment", "Equipment and premises", item("oven", ""), item("fridge", "stock spoils", "B")));
  assert.deepEqual([b.what, b.loss], ["fridge", "stock spoils"]);
  // No item says what happens: the group alone, as before.
  const c = of(need("equipment", "Equipment and premises", item("oven", "")));
  assert.deepEqual([c.what, c.loss, c.label], ["", "", "Equipment and premises"]);
});
