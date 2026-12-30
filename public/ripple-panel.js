// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// "Could this reach you?" for your own situation: routes from the incident record to things the AI services said you
// rely on, the steps and evidence behind each, and a labelled what-if for demand moving to a different provider.
import { el, div, span, btn, icon, date, details } from "./ui.js";
import { chip, badge, section, evidenceItem, verificationLine, callCard } from "./panels.js";
import { routesFor, traceLinks, pressure, mentionedProvider, aiName } from "./ripples.js";
import { CASES, startCase } from "./cases.js";
import { service } from "./words.js";

const daysOf = (n) => `${n} ${n === 1 ? "day" : "days"}`;
const dollars = (n) => `A$${n.toLocaleString("en-AU")}`;

/** The section: a route picker, the recorded path of the picked route, or the switching what-if. */
export function ripplePanel(r, ctx) {
  const ripple = ctx.ripple;
  if (!ripple) return routeList(r, ctx);
  if (ripple.model) return modelView(r, ripple, ctx);
  return pathView(r, ripple, ctx);
}

// Every way an incident on record could touch you: named organisations first, sector-only links marked apart.
function routeList(r, ctx) {
  const routes = routesFor(r, ctx.incidentId);
  const named = routes.filter((x) => x.mode === "named");
  const industry = routes.filter((x) => x.mode === "industry");
  const own = [r.about, ...(r.answers || []).map((a) => a.a)].join(" ").toLowerCase();
  const card = (x) => {
    const b = btn(
      "route action",
      `Show the path to ${x.name}`,
      () => ctx.pick(x),
      div("row", chip(x.name), badge(x.standing === "affected" ? "reported" : "stated", x.standing), x.start ? el("time", "mono muted", date(x.start, true)) : null),
      el("p", "", `${x.origin}: ${x.says}.`),
      el("small", "muted", `You might be connected through ${x.need.label.toLowerCase()}. ${own.includes(x.name.toLowerCase()) ? "You named it yourself." : "Suggested by AI, not checked."}`),
    );
    return b;
  };
  const same = (x) => {
    const b = btn(
      "route action",
      `Try a switch in ${x.need.label.toLowerCase()} after the ${x.origin} incident`,
      () => ctx.model(x),
      div("row", chip(x.need.label), x.start ? el("time", "mono muted", date(x.start, true)) : null),
      el("p", "", `An incident was reported at ${x.origin} in this industry. No switch is on record.`),
      el("small", "muted", "If customers switched, could your provider keep up? Suggested because it is the same kind of need, not because the two providers are proven substitutes."),
    );
    return b;
  };
  // Your own idea: any need in the current situation may be tried, whether or not a match was found.
  const which = el("select");
  which.setAttribute("aria-label", "A need you rely on");
  for (const n of r.needs) {
    const o = el("option", "", n.label);
    o.value = n.kind;
    which.append(o);
  }
  const tryAny = r.needs.length
    ? div(
        "strand",
        div("row", el("strong", "", "Your own what-if"), chip("not on record", "")),
        el("label", "field", span("", "Try switching providers for"), which),
        btn("btn outline", "Model a switch", () => ctx.model({ incidentId: ctx.incidentId, origin: null, start: null, need: r.needs.find((n) => n.kind === which.value) || r.needs[0], name: null, node: null, standing: "possible", says: null, mode: "industry", hypothesis: true }), "Model a switch"),
        el("small", "muted", "This is your hypothesis: no incident or link is claimed. The figures you type stay in this browser and are not sent anywhere."),
      )
    : null;
  // The current incident's routes stay visible; routes on other incidents collapse into a disclosure.
  const here = named.filter((x) => x.incidentId === ctx.incidentId);
  const elsewhere = named.filter((x) => x.incidentId !== ctx.incidentId);
  return section(
    "Could this reach you?",
    ...(here.length
      ? here.map(card)
      : named.length
        ? []
        : [el("p", "muted", `No incident on record names an organisation the ${service()}s suggested for you. Cascade tracks a limited number of incidents, so this is not an all-clear.`)]),
    elsewhere.length ? details(`${elsewhere.length} named on other incidents`, ...elsewhere.map(card)) : null,
    industry.length ? el("h2", "sec-title", "Same kind of need, not a known link") : null,
    ...industry.map(same),
    tryAny,
    ctx.missed ? el("p", "muted", `${ctx.missed} saved map${ctx.missed === 1 ? "" : "s"} could not be read, so this list may be incomplete.`) : null,
    ctx.incomplete ? el("p", "muted", "The list of found incidents could not be checked, so this list may be incomplete.") : null,
  );
}

// The dated effect the incident's origin actually reported, kept distinct from any what-if. Unknown stays unknown.
function onRecord(g) {
  const rows = (g.findings || [])
    .filter((f) => f.kind === "effect" && f.subject === g.origin && ["confirmed", "stated"].includes(f.status) && !f.verification?.failed && f.publishedAt)
    .sort((a, b) => (a.publishedAt || "").localeCompare(b.publishedAt || ""));
  if (!rows.length) return el("p", "muted", "No dated effect of the incident is on record at its origin.");
  const row = (f) => div(
    "said",
    el("p", "", f.statement),
    el("small", "muted", date(f.publishedAt, true)),
    (f.evidence || []).length ? details("Source and checks", ...f.evidence.map((e) => evidenceItem(e)), verificationLine(f.verification)) : null,
  );
  return div(
    "strand",
    div("row", el("strong", "", "What was reported"), chip("on record", "agreed")),
    ...rows.slice(0, 3).map(row),
    rows.length > 3 ? details(`All ${rows.length} on record`, ...rows.slice(3).map(row)) : null,
  );
}

// The recorded path for a named route, step by step, with what is behind each link.
function pathView(r, ripple, ctx) {
  const { route, g } = ripple;
  if (!g) return section("Could this reach you?", div("loading", span("spinner"), el("p", "muted", "Reading the saved map…")));
  const trace = traceLinks(g, route.node);
  const byId = new Map((g.nodes || []).map((n) => [n.id, n]));
  const findingsById = new Map((g.findings || []).map((f) => [f.id, f]));
  const questions = new Map((g.questions || []).map((x) => [x.id, x]));
  const calls = new Map((g.calls || []).map((x) => [x.id, x]));
  const said = route.need.said || [];
  const whoNamed = (route.need.names || []).find((n) => n.name === route.name);
  // Parallel links, grouped by how far from the origin they land, endpoints named on each.
  const steps = trace
    ? div(
        "chain",
        div("chain-step o-0", span("step mono", "00"), span("", el("strong", "", trace.origin.name), el("small", "", "Where this incident began"), badge("origin"))),
        ...trace.links.map((l) => {
          const to = byId.get(l.to);
          const far = trace.nodes.find((n) => n.id === l.to)?.distance;
          const findings = (l.findingIds || []).map((id) => findingsById.get(id)).filter(Boolean);
          return div(
            "chain-step",
            span("step mono", far != null ? `${String(far).padStart(2, "0")}` : "??"),
            span("", `${byId.get(l.from)?.name || l.from} → `, el("strong", "", to?.name || l.to), el("small", "", l.relation || ""), badge(l.status)),
            details(
              "Why this link?",
              ...(l.evidence || []).map((e) => evidenceItem(e)),
              ...findings.map((f) =>
                div(
                  "finding",
                  el("p", "", f.statement),
                  questions.get(f.questionId)?.text ? el("small", "muted", `Asked: ${questions.get(f.questionId).text}`) : null,
                  calls.get(f.callId) ? callCard(calls.get(f.callId)) : null,
                  verificationLine(f.verification),
                ),
              ),
              !(l.evidence || []).length && !findings.length ? el("p", "muted", "No evidence is stored with this link.") : null,
            ),
          );
        }),
      )
    : el("p", "notice", `${route.name} is on the ${route.origin} map, but no chain of reliance connects it to the origin. Its standing there: ${route.standing}.`);
  const wording = said.map((s) => el("p", "behind", el("small", "muted", aiName(r, s.miner)), ` “${s.what}”`));
  const canModel = (r.needs || []).includes(route.need);
  return section(
    "Could this reach you?",
    div("row", btn("btn outline", "Back to all routes", () => ctx.close(), "Back to all routes")),
    el("p", "", `${route.name}, through ${route.need.label.toLowerCase()}, on the ${route.origin} map.`),
    onRecord(g),
    whoNamed
      ? el("small", "muted", `${whoNamed.by.length > 1 ? `Both ${service()}s` : `One ${service()}`} named ${route.name} for this.`)
      : el("small", "muted", `The ${service()}s named this kind of thing, not this name.`),
    ...wording,
    steps,
    route.standing === "possible" ? el("p", "muted", "A link alone is not an effect: no source says the incident reached it.") : null,
    trace
      ? div(
        "row wrap",
        btn("btn outline", "View the saved map", () => ctx.viewMap(route), icon("map", 15), "View the saved map"),
        canModel ? btn("btn outline", "Model switching providers", () => ctx.model(route), "Model switching providers") : null,
      )
      : null,
    el("small", "muted", "A possible path of reliance, not proof anything travelled it. Nobody has worked out how likely it is."),
  );
}

// The what-if: your own figures, three labelled cases, a schematic map beside them.
function modelView(r, ripple, ctx) {
  const { route, inputs } = ripple;
  const live = el("div", "case-out");
  live.setAttribute("aria-live", "polite");
  const days = () => ripple.days[ripple.case];
  const p = () => pressure(inputs, days());
  const ownPairBad = () => {
    const a = inputs.own,
      b = inputs.price;
    if (!String(a).trim() && !String(b).trim()) return null;
    if (!String(a).trim() || !String(b).trim()) return "The possible extra bill needs both your units a day and the surcharge each.";
    if (Number(a) > Number(inputs.normal)) return "Your units a day cannot be more than the provider's whole usual day.";
    return null;
  };
  const render = () => {
    const rows = Object.entries(CASES).map(([k, name]) => {
      const x = pressure(inputs, ripple.days[k]);
      const d = div(
        "",
        el("strong", "", name),
        span("", `${ripple.days[k] === "" ? "?" : ripple.days[k]} ${Number(ripple.days[k]) === 1 ? "day" : "days"}`),
        span("", x.queue == null ? "Say more to see a queue" : x.queue === 0 ? "Covered" : `${x.queue} waiting`),
        x.queue ? span("", x.clear == null ? "No spare to clear it" : `${daysOf(x.clear)} to clear`) : null,
        x.cost != null ? span("", `${dollars(x.cost)} extra`) : null,
      );
      if (k === ripple.case) d.setAttribute("aria-current", "true");
      return d;
    });
    const x = p();
    const tip = ownPairBad();
    live.replaceChildren(...[
      div("case-table", ...rows),
      x.spare != null ? el("p", "muted", `Spare capacity each day: ${x.spare} units.`) : null,
      x.queue == null
        ? el("p", "notice", "Fill in the provider's usual day, its daily capacity and the extra diverted, as whole units per day, to see a queue. Days run 0 to 365, capacity above zero and at least the usual day.")
        : x.queue > 0
          ? el("p", "", `If the extra load stopped after ${daysOf(Number(days()))}, the backlog would be about ${x.queue} units${x.clear == null ? ", with no spare capacity to clear it" : ` and take about ${daysOf(x.clear)} to clear`}.`)
          : el("p", "", `At ${dLabel(days())} the switch is covered: nothing queues.`),
      x.queue > 0 && (r.serves || []).length
        ? el("p", "muted", `If your orders were held up, ${r.serves.map((s) => s.said?.[0]?.what || s.label).join(", ")} could be affected too. Check the promised delivery date before changing plans.`)
        : null,
      tip ? el("p", "notice", tip) : null,
      x.cost != null ? el("p", "", `${dollars(x.cost)} possible extra bill if every one of your units carried the surcharge. A what-if, not a verified loss.`) : null,
      el("p", "muted", "Normal demand continues underneath. This is a queue estimate, not a promise of first-come-first-served or your own delivery time."),
      el("p", "", "Worth asking the provider: how much spare capacity do you hold, and does the quoted surcharge apply to every unit?"),
      el("small", "muted", "What you type stays in this browser and is not sent anywhere."),
    ].filter(Boolean));
  };
  const dLabel = (d) => `${Number(d)} ${Number(d) === 1 ? "day" : "days"}`;
  const num = (label, key, more = {}) => {
    const i = el("input");
    Object.assign(i, { type: "number", min: "0", step: "1", inputMode: "numeric", value: inputs[key] ?? "", ...more });
    i.setAttribute("aria-label", label);
    i.oninput = () => {
      inputs[key] = i.value;
      results();
      ctx.changed();
    };
    return i;
  };
  const field = (label, ...x) => div("field", span("", label), ...x);
  const seg = div(
    "segment",
    ...Object.entries(CASES).map(([k, name], i) => {
      const b = btn("seg", name, () => {
        ripple.case = k;
        seg.style.setProperty("--i", String(i));
        for (const x of seg.children) x.setAttribute("aria-pressed", String(x === b));
        results();
        ctx.changed();
      }, name);
      b.setAttribute("aria-pressed", String(ripple.case === k));
      return b;
    }),
  );
  seg.setAttribute("aria-label", "Case");
  seg.style.setProperty("--i", String(Object.keys(CASES).indexOf(ripple.case)));
  const muddled = () => Number(ripple.days.best) > Number(ripple.days.baseline) || Number(ripple.days.baseline) > Number(ripple.days.worst);
  const dayField = div(
    "trio",
    ...Object.entries(CASES).map(([k, name]) => {
      const i = el("input");
      Object.assign(i, { type: "number", min: "0", max: "365", step: "1", inputMode: "numeric", value: ripple.days[k] });
      i.setAttribute("aria-label", `${name}, days`);
      i.oninput = () => {
        ripple.days = { ...ripple.days, [k]: i.value };
        results();
        ctx.changed();
      };
      return el("label", "", span("muted", name), i);
    }),
  );
  const warn = el("p", "notice", "Your best case lasts longer than a worse one. Check the days.");
  warn.hidden = true;
  const results = () => {
    warn.hidden = !muddled();
    render();
  };
  // The provider the person named themselves, when exactly one suggestion matches their words (not for a hypothesis).
  const mentioned = route.mode !== "named" && !route.hypothesis ? mentionedProvider(r, route.need) : null;
  const s = section(
    `If customers switched: ${route.need.label.toLowerCase()}`,
    div("row", btn("btn outline", route.mode === "named" ? "Back to the recorded path" : "Back to all routes", () => (route.mode === "named" ? ctx.showPath() : ctx.close()), route.mode === "named" ? "Back to the recorded path" : "Back to all routes")),
    el("p", "", route.mode === "named"
      ? `If you could not use ${route.name}, could a different provider keep up?`
      : route.hypothesis
        ? "If customers had to move, could your provider keep up?"
        : mentioned
          ? `You mentioned ${mentioned}. What if customers switched from ${route.origin} to ${mentioned}? We have not established that they offer the same service or that anyone switched.`
          : `If customers had to move after the incident at ${route.origin}, could your provider keep up?`),
    route.hypothesis ? el("p", "muted", "Your hypothesis: no incident or link to you is claimed.") : el("p", "muted", "The same kind of need, not a proven substitute."),
    route.hypothesis ? null : onRecord(ripple.g),
    seg,
    warn,
    field("Their usual day (units)", num("Provider's normal units per day", "normal")),
    field("The most they can handle a day (units)", num("Provider's daily capacity", "capacity")),
    field("Extra units diverted to them a day (units)", num("Extra diverted units per day", "extra")),
    details(
      "Your own units, if a surcharge applies (optional)",
      field("Your units per day", num("Your units per day", "own")),
      field("Extra A$ per one of yours", num("Extra dollars per one of yours", "price", { step: "0.01", inputMode: "decimal" })),
      el("small", "muted", "The two go together: give both for a possible extra bill, or neither."),
    ),
    field("How long the extra demand lasts, in days", dayField, el("small", "muted", "Cascade picked the three durations to start from; they are assumptions to edit, with no evidence behind them.")),
    live,
    details(
      "How this is worked out",
      el("p", "", "Spare capacity is the provider's daily capacity minus its usual day. Demand above that spare queues and builds each day. If the extra load stops, the backlog clears at the spare rate; with no spare it does not clear while the rush lasts."),
      el("p", "muted", "The possible extra bill assumes every one of your own units carries the surcharge for each of the days. Queue and bill are never added together. A simulation, not a forecast."),
    ),
    div("row wrap", btn("btn outline", "Close this and go back to the incident map", () => ctx.close(), icon("map", 15), "Back to the incident map")),
  );
  s.classList.add("mine");
  results();
  return s;
}

export const newRipple = (route) => ({ route, incidentId: route.incidentId, g: null, model: false, inputs: { normal: "", capacity: "", extra: "", own: "", price: "" }, days: { ...startCase().days }, case: "baseline" });
