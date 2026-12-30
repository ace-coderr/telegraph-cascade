// SPDX-License-Identifier: Apache-2.0
// New in the community continuation, December 2026. See CHANGES.md.
// "What this run found": the findings of a run that was not saved, shown to the visitor who ran it.
import { el, div, btn, details, link, date } from "./ui.js";
import { badge } from "./panels.js";
import { STATUS, runHeadline, runNote, foundNothingNew } from "./core.js";

const SHOWN = 5;
const label = (status) => STATUS[status]?.label || status;
// The same words in the middle of a line. Only the first letter is lowered, so "DNS" stays as it is.
const within = (status) => label(status).replace(/^./, (c) => c.toLowerCase());
const group = (title, items) => (items.length ? div("found-group", el("h3", "", `${title} · ${items.length}`), ...items) : null);
// A long list keeps its first entries in view and folds the rest.
const folded = (items, word) => (items.length > SHOWN ? [...items.slice(0, SHOWN), details(`${items.length - SHOWN} more ${word}`, ...items.slice(SHOWN))] : items);
const bullets = (list, line) => el("ul", "", ...list.map((n) => el("li", "", line(n))));
const listed = (title, list, line) =>
  list.length
    ? div("found-group", el("h3", "", `${title} · ${list.length}`), bullets(list.slice(0, SHOWN), line), list.length > SHOWN ? details(`${list.length - SHOWN} more names`, bullets(list.slice(SHOWN), line)) : null)
    : null;

function source(s) {
  const when = s.publishedAt ? `, ${date(s.publishedAt, true)}` : "";
  if (s.url) return link(s.url, `${s.publisher || "Source"}${when}`);
  return el("small", "muted", `${s.publisher || "Source"}${when}${s.quote ? `: ${s.quote}` : ""}`);
}
const finding = (f) =>
  div(
    "found-finding",
    badge(f.status),
    el("p", "", f.statement),
    div("found-sources", ...(f.sources.length ? f.sources.map(source) : [el("small", "muted", f.method || "No source page was given.")])),
  );
// Why an entry counts as not confirmed: the whole of it, or only what it said about it.
function missing(n) {
  if (n.lacks.includes("entry")) return `${n.name} (saved as ${within(n.status)})`;
  const parts = n.lacks.map((l) => (l === "status" ? `saved as ${within(n.status)}, this run only found ${within(n.seen)}` : `its ${l} was not found this time`));
  return `${n.name}: ${parts.join("; ")}`;
}

export function foundCard(found, organisation, onClose) {
  const names = (list) => list.map((n) => n.name).join(", ");
  const again = found.confirmed;
  const card = el(
    "section",
    "found-card",
    div("found-head", el("h2", "", "What this run found"), btn("btn outline found-close", "Close", onClose)),
    organisation ? el("small", "muted", organisation) : null,
    el("p", "found-line", runHeadline(found)),
    el("p", "found-note", runNote(found)),
    foundNothingNew(found) ? el("p", "found-none", `It found nothing new.${again.length ? "" : " It confirmed none of the saved entries again."}`) : null,
    group("New organisations", folded(found.newOrganisations.map((n) => div("found-row", badge(n.status), el("strong", "", n.name))), "organisations")),
    group("Changed statuses", folded(found.statusChanges.map((c) => el("p", "", `${c.name}: ${label(c.from)} → ${label(c.to)}`)), "changes")),
    group("New findings", folded(found.newFindings.map(finding), "findings")),
    // Where nothing is new, what was confirmed is the answer, so it is all written out.
    again.length ? (foundNothingNew(found) ? div("found-group", el("h3", "", `Confirmed again · ${again.length}`), el("p", "", names(again))) : listed("Confirmed again", again, (n) => n.name)) : null,
    listed("Not confirmed in this run", found.notConfirmed, missing),
  );
  card.setAttribute("aria-label", "What this run found");
  card.querySelector(".found-close").setAttribute("aria-label", "Close what this run found");
  return card;
}
