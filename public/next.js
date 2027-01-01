// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// What to watch and what to do next, for a person's own situation. Worked out in the page from what the two miners said
// they rely on, so it asks nobody. The steps are Cascade's own suggestions: ordinary preparation, not advice on a
// particular business, and never a sign that something is about to fail.
import { leaning } from "./cases.js";
import { service, aService } from "./words.js";

const DO = {
  supplies: "Ask your main supplier what happens if they cannot deliver, and write down one other place you could buy from.",
  power: "List what stops without electricity and how long each can wait. Keep your phone and card reader charged.",
  water: "Work out how long you can go without running water, and store some if you need it every day.",
  fuel: "Know a second place to fill up, and do not let the tank run low.",
  transport: "Find one other route or carrier now, and decide who you would call first if something ran late.",
  payments: "Find out who runs your card machine and whether it works without internet. Keep a way to take cash.",
  connection: "Have a second way to get online, such as a phone on another network. Keep key numbers on paper.",
  software: "Turn on two-step sign-in, and keep a copy of your orders and contacts that opens without internet.",
  people: "Agree who could step in, and write down the one or two jobs only one person knows.",
  equipment: "Write down who repairs it and how long a replacement takes.",
  rules: "Check when each licence or permit runs out, and who to call about it.",
  weather: "Decide now which warning would make you close, move stock or stay off the road.",
};
const hitBy = (need) => need.names.flatMap((n) => n.record.filter((r) => r.standing !== "possible").map((r) => ({ name: n.name, ...r })))[0] || null;
const list = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

/** Up to three steps, most pressing first: something on record, then what other things lean on, then what both miners named. */
export function nextSteps(result) {
  const steps = result.needs
    .filter((n) => DO[n.kind])
    .map((n, i) => {
      const hit = hitBy(n);
      const on = leaning(result.needs, n.kind).map((x) => x.label.toLowerCase());
      const why = hit
        ? `${hit.name} was ${hit.standing === "origin" ? "where an incident on record began" : "affected by an incident on record"}, and you may rely on it.`
        : on.length
          ? `By the ${service()}s' account, ${list(on.length > 3 ? [...on.slice(0, 2), `${on.length - 2} other things`] : on)} ${on.length > 1 ? "lean" : "leans"} on it too.`
          : n.agreed
            ? `Both ${service()}s named it.`
            : `One ${service()} named it.`;
      return { kind: n.kind, label: n.label, what: n.said[0].what, why, do: DO[n.kind], score: (hit ? 4 : 0) + Math.min(3, on.length) + (n.agreed ? 1.5 : 0) - i / 100 };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  return steps.map(({ score, ...s }) => s);
}
const PEOPLE = { customers: "your customers", resellers: "the businesses you supply", community: "the people who depend on you" };
/** Who to tell. Named by kind, because the miners' own words are often what those people get, such as "coffee and food". Null when the miners named nobody. */
export const tell = (result) => {
  const who = [...new Set(result.serves.map((s) => PEOPLE[s.kind]).filter(Boolean))];
  return who.length ? `Decide how you would reach ${list(who)} if you had to stop.` : null;
};

const ROADS = {
  NSW: ["Live Traffic NSW", "https://www.livetraffic.com/"],
  QLD: ["QLDTraffic", "https://qldtraffic.qld.gov.au/"],
  SA: ["Traffic SA", "https://www.traffic.sa.gov.au/"],
  WA: ["Main Roads WA", "https://www.mainroads.wa.gov.au/pages/alerts.aspx"],
};
/** The official pages for the things on their list. */
export function follow(result) {
  const has = (...kinds) => result.needs.some((n) => kinds.includes(n.kind));
  const words = [result.about, ...result.needs.filter((n) => n.kind === "supplies").flatMap((n) => n.said.map((s) => `${s.what} ${s.behind}`))].join(" ");
  const roads = result.states.map((s) => ROADS[s]).find(Boolean);
  return [
    { name: "Bureau of Meteorology", url: "https://www.bom.gov.au/australia/", for: "Weather warnings in force" },
    has("transport", "fuel") && roads ? { name: roads[0], url: roads[1], for: "Road closures and conditions" } : null,
    has("software", "payments", "connection") ? { name: "Australian Cyber Security Centre", url: "https://www.cyber.gov.au/alerts-and-advisories", for: "Cyber alerts" } : null,
    has("payments") ? { name: "Scamwatch", url: "https://www.scamwatch.gov.au/", for: "Fake invoices and other scams" } : null,
    /\b(food|fruit|berr(y|ies)|strawberr\w*|apples?|vegetables?|produce|meat|dairy|milk|bread|bak(ery|ing)|caf[eé]|restaurant|eggs?)\b/i.test(words) ? { name: "Food Standards Australia New Zealand", url: "https://www.foodstandards.gov.au/food-recalls/recall-alert", for: "Food recalls" } : null,
  ].filter(Boolean);
}

const ZONES = { NSW: "Sydney", ACT: "Sydney", VIC: "Melbourne", QLD: "Brisbane", SA: "Adelaide", WA: "Perth", TAS: "Hobart", NT: "Darwin" };
/** When it was read, on the clocks where the person is. */
const clock = (t, state) => {
  const at = (o) => new Intl.DateTimeFormat("en-AU", { timeZone: ZONES[state] ? `Australia/${ZONES[state]}` : "UTC", ...o }).format(new Date(t)).replace(/\s/g, " ");
  return `${at({ hour: "numeric", minute: "2-digit", hour12: true })} on ${at({ day: "numeric", month: "short" })}, ${ZONES[state] ? "local time" : "UTC"}`;
};
/** A wholesale price per MWh, in the unit a household bill uses. */
const perUnit = (mwh) => {
  const cents = Math.abs(mwh) / 10;
  return `${mwh < 0 ? "minus " : ""}${cents < 100 ? `${Number(cents.toFixed(1))} cents` : `A$${(cents / 100).toFixed(2)}`} per kilowatt hour (kWh)`;
};
// The words that name a whole state or the country, which is not a town.
const WIDE = /\b(new south wales|western australia|south australia|australian capital territory|northern territory|victoria|queensland|tasmania|australia)\b/gi;
const SHORT = /\b(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\b/g;
// Said after "in" or "near" without naming a town.
const NOT_TOWNS = new Set("a an the my our your their his her its this that these those one two some all most each every north south east west northern southern eastern western central far regional rural remote country outer inner town city area suburbs summer winter autumn spring january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday morning mornings evening evenings night nights person cash bulk it retail hospitality aged schools hospitals homes wa sa vic nsw qld tas act nt".split(" "));
const isTown = (words) => words.toLowerCase().split(/\s+/).some((w) => !NOT_TOWNS.has(w));
/** Whether the words name somewhere smaller than a state. It is asked only when that place is not one we can check. */
export function namesATown(words) {
  const text = String(words || "");
  const t = text.replace(WIDE, ".").replace(SHORT, ".");
  const after = [...t.matchAll(/\b(?:[Ii]n|[Nn]ear|[Oo]utside|[Aa]round|(?:am|I'm|[Ww]ork) from)\s+(?:the\s+)?([A-Z][a-z'-]+(?:\s+[A-Z][a-z'-]+)*)/g)];
  // "Fremantle, WA"
  const before = [...text.matchAll(/\b([A-Z][a-z'-]+(?:\s+[A-Z][a-z'-]+)*),\s*(?:NSW|VIC|QLD|WA|SA|TAS|ACT|NT)\b/g)];
  // Someone typing without capitals.
  const plain = text === text.toLowerCase() ? [...t.matchAll(/\b(?:in|near|outside|around)\s+([a-z][a-z'-]+)/g)] : [];
  return [...after, ...before, ...plain].some((m) => isTown(m[1]));
}
/** Why a capital was checked for someone whose town is not drawn: they named one we can't place, or only a state. */
export function capitalNote(capital, state, words) {
  const kind = state === "NT" || state === "ACT" ? "territory" : "state";
  return namesATown(words) ? `We can't place your exact town, so ${capital}, the ${kind} capital, was checked instead.` : `You gave a ${kind}, so ${capital}, its capital, was checked.`;
}
/** What the live readings say, in words. `now` is the answer of /api/situation?near=. */
export function watchWords(now, words = "") {
  if (!now) return { storm: null, price: null, note: "The storm risk could not be read just now, so it is unknown, not low." };
  const where = now.named ? `Storm risk in ${now.city}` : `${capitalNote(now.city, now.state, words)} Storm risk there`;
  const { storm, price, second } = now;
  return {
    storm: storm
      ? { level: storm.level, act: storm.level === "HIGH" || storm.level === "SEVERE", text: `${where}: ${storm.level.toLowerCase()}, with gusts up to ${storm.gustKmh} km/h${storm.estimated ? " (estimated)" : ""}, for the ${now.hours} hours from ${clock(storm.readAt, now.state)}.`, readAt: storm.readAt }
      : null,
    second: second ? { text: `A second forecast, from Storm Rider: ${second.level.toLowerCase()}, with gusts up to ${second.gustKmh} km/h. It is not an official warning.`, read: `Read at ${clock(second.readAt, now.state)}.` } : null,
    price: price ? { text: `Wholesale electricity in ${now.region}: about ${perUnit(price.audPerMwh)}. This is what power companies pay, not your bill.`, read: `Read at ${clock(price.readAt, now.state)}.` } : null,
    note: storm ? null : now.unasked ? "Storm risk was not checked for this saved answer, so it is unknown, not low." : now.limited ? "Storm risk was not checked, because today's paid calls are used up. It is unknown, not low." : "No usable answer on storm risk, so it is unknown, not low.",
  };
}

// ---------- the short answer at the top (Chrysolite's idea) ----------
const SPAN = { minute: 1 / 60, hour: 1, day: 24, week: 168, month: 720 };
const FEW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
/** How soon the words say it bites, in hours: the earliest time they give. Infinity when they give none. */
export function howSoon(words) {
  const t = String(words || "").toLowerCase();
  const at = [];
  if (/\b(at once|immediate(ly)?|instant(ly)?|straight ?away|right away)\b/.test(t)) at.push(0);
  if (/\b(same|that|the) day\b|\btoday\b/.test(t)) at.push(12);
  if (/\b(next (day|morning)|overnight|tomorrow)\b/.test(t)) at.push(24);
  if (/\bnext week\b/.test(t)) at.push(168);
  // "within 2 days", "a week", "6 to 8 weeks"; with no number, "within hours" is taken as three of them.
  for (const [, n, , unit, many] of t.matchAll(/(?:\b(\d+|an?|one|two|three|four|five|six|seven)(?:\s*(?:to|or|-)\s*(\d+|\w+))?\s+)?\b(minute|hour|day|week|month)(s?)\b/g))
    if (n || many) at.push((n ? FEW[n] || Number(n) : 3) * SPAN[unit]);
  return Math.min(Infinity, ...at);
}
/** What could stop them first: the thing the AI services say bites soonest, or else the top step below. And the step for it. */
export function inShort(result) {
  const top = nextSteps(result)[0];
  const said = result.needs.flatMap((need) => need.said.map((s) => ({ need, what: s.what || "", loss: s.ifLost || "", soon: howSoon(s.ifLost) })));
  const soonest = Math.min(Infinity, ...said.map((x) => x.soon));
  const same = said.filter((x) => x.soon === soonest);
  const pick = soonest < Infinity ? same.find((x) => x.need.agreed) || same[0] : null;
  const need = pick?.need || result.needs.find((n) => n.kind === top?.kind) || result.needs[0];
  if (!need) return null;
  // The thing named and the "If it stopped" words are read from the one item, so the two always match.
  const item = pick || said.find((x) => x.need === need && x.loss);
  const loss = item?.loss || "";
  const why = pick ? "It says you would feel this one soonest." : top?.why || "";
  return { kind: need.kind, label: need.label, what: item?.what || "", loss: loss.replace(/[.\s]+$/, ""), why, do: DO[need.kind] || null };
}
/**
 * What is known near them, in a line or two: the storm reading and the power notices already on the page. What was not
 * checked says so. `state` is the one they named, or undefined; `now` is the answer of /api/situation?near=.
 */
export function nearShort(state, now, grid) {
  if (!state) return { act: false, lines: ["You have not said where you are, so nothing near you was checked."] };
  const lines = [];
  let read = "";
  const act = ["HIGH", "SEVERE"].includes(now?.storm?.level);
  if (now?.storm) {
    const { level, gustKmh, readAt } = now.storm;
    const risk = `${level.toLowerCase()}${act ? `, with gusts up to ${gustKmh} km/h` : ""}`;
    const where = now.named ? now.city : `${now.city}, the ${["NT", "ACT"].includes(now.state) ? "territory" : "state"} capital,`;
    lines.push(`Storm risk in ${where} is ${risk}.`);
    read = `Checked at ${clock(readAt, now.state)}.`;
  } else lines.push("Storm risk near you could not be checked, so it is unknown, not low.");
  const when = grid?.window?.date ? `in the notices for ${grid.window.date}` : "in the last 24 hours";
  for (const g of grid?.regions || []) {
    if (g.events.some((e) => e.supplyLost === true)) lines.push(`A loss of power supply was reported in ${g.name} ${when}.`);
    else if (g.supplyLost === false) lines.push(`No loss of power supply was reported in ${g.name} ${when}.`);
  }
  return { act, lines, read };
}
