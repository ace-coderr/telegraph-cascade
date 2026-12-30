// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// The opt-in check of one reported effect on a saved map. Results are kept in memory only, keyed to the exact
// map version and finding, so a reopened panel shows the result it already paid for and never asks again.
import { el, div, btn, details, link, request } from "./ui.js";
import { callCard } from "./panels.js";
import { reports } from "./assurance.js";
import { service, aService } from "./words.js";

const runs = new Map();
const picked = new Map();
const headings = {
  passage: () => `${aService()} found a matching passage. Compare it with the original.`,
  conflict: () => `${aService()} reports a conflict. Read both sources before relying on this.`,
  unresolved: () => `${aService()} could not confirm this report. That does not mean it is false.`,
  unavailable: "No usable evidence check came back.",
};
const verdicts = {
  satisfies: "Meets the wording request.",
  partially_satisfies: "Partly meets the wording request.",
  fails: "Does not meet the wording request.",
};

function outcome(r) {
  const rec = r.record || {};
  const w = r.wording || {};
  return div(
    "report-out",
    el("strong", "", typeof headings[rec.status] === "function" ? headings[rec.status]() : headings.unavailable),
    rec.quote ? el("blockquote", "", rec.quote) : null,
    rec.url ? link(rec.url, "Passage found") : null,
    rec.url && rec.sameSource ? el("small", "muted", "Same source, not independent confirmation.") : null,
    rec.url && !rec.sameSource ? el("small", "muted", "A different page from the original. Read both before relying on this.") : null,
    rec.date ? el("small", "muted", "Source publication: " + rec.date) : null,
    el("strong", "", typeof w.score === "number" ? `A second ${service()} scored the wording ${w.score}/10` : "No usable wording check came back."),
    w.status && w.status !== "unavailable" ? el("small", "muted", verdicts[w.status] || "") : null,
    el("small", "muted", "This is not a probability or a check of the facts."),
    details(
      "How this works",
      el("p", "muted", "Fourcast (miner #6309) looks for a published passage. Cognivern (miner #6898) checks the wording of the summary."),
      el("p", "q", r.report.event),
      el("p", "q", r.report.task),
      ...(w.checks || []).map((c) => div("check", el("small", "", `${c.passed ? "pass" : "miss"}: ${c.requirement}`), el("small", "muted", c.detail))),
      ...(r.calls || []).map(callCard),
    ),
    (r.next || []).length ? details("Still open", ...r.next.map((q) => div("unknown", el("p", "", q.question), el("small", "muted", q.falsifier)))) : null,
  );
}

export function reportPanel(g, enabled) {
  const choices = reports(g);
  if (!choices.length) return null;
  const mapKey = JSON.stringify([g.incidentId, g.version]);
  const picker = el(
    "select",
    "",
    ...choices.map((r, i) => {
      const o = el("option", "", [r.dated, r.subject, r.result.split(": ")[0].slice(0, 60)].join(" / "));
      o.value = String(i);
      return o;
    }),
  );
  picker.setAttribute("aria-label", "Reported effect");
  const view = div("brief");
  view.setAttribute("aria-live", "polite");
  function render() {
    picker.selectedIndex = Math.max(0, choices.findIndex((r) => r.findingId === picked.get(mapKey)));
    const r = choices[picker.selectedIndex],
      { incidentId, version } = g,
      findingId = r.findingId;
    const id = JSON.stringify([incidentId, version, findingId]);
    const previous = runs.get(id);
    const check = btn("btn outline", "Check this report", async () => {
      if (runs.has(id)) return;
      const waiting = request("/api/investigate", { action: "check-report", incidentId, version, findingId }, 43000);
      runs.set(id, waiting);
      render();
      try {
        const response = await waiting;
        if (response.version !== version || response.incidentId !== incidentId || response.report?.findingId !== findingId || response.report?.event !== r.event || response.report?.result !== r.result) throw Error();
        runs.set(id, response);
      } catch (e) {
        runs.set(id, { problem: e.limited || "No result received. Refresh the map before trying again. A sent check may still cost money." });
      }
      render();
    });
    view.replaceChildren(el("p", "", r.result), link(r.source, "Original source"), el("p", "", r.event), el("small", "muted", "Wording check: " + r.task));
    if (previous instanceof Promise) {
      view.append(el("p", "muted", "Checking the public report..."));
      // A panel rebuilt while a check is still running still shows its result when it lands, success or failure.
      const again = () => {
        if (view.isConnected) render();
      };
      previous.then(again, again);
      return;
    }
    if (previous?.problem) {
      view.append(el("p", "notice", previous.problem));
      return;
    }
    if (previous) {
      view.append(outcome(previous));
      return;
    }
    view.append(el("small", "muted", enabled ? "Two checks through Telegraph, up to 0.02 test USDC from the site budget. Only the public report is sent." : "Live checks are off. The original source is still available."));
    if (enabled) view.append(check);
  }
  picker.addEventListener("change", () => {
    picked.set(mapKey, choices[picker.selectedIndex].findingId);
    render();
  });
  render();
  const box = details("Check a reported effect", picker, view);
  box.classList.add("assurance");
  return box;
}
