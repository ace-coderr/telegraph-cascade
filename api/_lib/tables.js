// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// What the official tables say about a person's own situation, beside what the two AI miners suggest.
// Truvian's miner #7052 reads the person's words into ABS industries (the ABS concordance and the 4,449 ANZSIC 2006
// primary activities), then follows the ABS 2023-24 input-output tables both ways, order by order, until a further
// order adds under 0.5%: what that industry needs per dollar and who buys from it. It asks instead of guessing when
// the words fit more than one industry. No model, no stored list of situations: the same words give the same answer.
//
// These are national industry averages, never facts about the person's own business, and are labelled so.
import { ask } from "./telegraph.js";
import { MINERS } from "./capabilities.js";

const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const str = (x, n = 200) => (typeof x === "string" ? x.replace(/[<>{}\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const cents = (x) => (num(x) === null ? null : Math.round(x * 10000) / 100);

/** The follow-up answers #7052 understands, recognised by the wording of its own two questions. */
export function tableAnswers(answers = []) {
  const out = {};
  for (const a of answers) {
    if (/\bgrow what you sell\b/i.test(a.q)) out.grow_or_sell = a.a;
    else if (/^Do you (grow or farm|make or process|sell to the public|import, wholesale or distribute|provide a service)\b.*"[^"]+"\?$/i.test(a.q)) out.activity_kind = a.a;
  }
  return out;
}

/** The parts of #7052's answer the page shows. Anything missing is left out, never filled in. */
export function readTables(data) {
  const d = data && typeof data === "object" ? data : null;
  if (!d || typeof d.answer !== "string") return null;
  const industry = (x) => (x && typeof x === "object" && typeof x.code === "string" ? { code: str(x.code, 8), name: str(x.name, 120) } : null);
  const pick = (t) => ({
    industry: industry(t),
    cents: num(t?.total_cents_per_dollar),
    directCents: num(t?.direct_cents_per_dollar),
    indirectPct: num(t?.indirect_share_pct),
    hidden: t?.hidden === true,
    chain: str(t?.strongest_chain, 240) || null,
  });
  const work = (Array.isArray(d.activities) ? d.activities : []).slice(0, 3).map((a) => {
    const up = a?.what_you_rely_on || {};
    const down = a?.who_relies_on_you || {};
    return {
      said: str(a?.you_said, 60),
      industry: industry(a?.industry),
      note: str(a?.kind_note, 200) || null,
      needsPerDollarCents: cents(up.per_dollar_total),
      orders: (Array.isArray(up.orders) ? up.orders : []).slice(0, 12).map((o) => ({ order: num(o?.order), cents: cents(o?.amount), cumulativePct: num(o?.cumulative_pct) })),
      stoppingRule: str(up.stopping_rule, 200) || null,
      importsPerDollarCents: num(a?.imported_inputs?.cents_per_dollar),
      relyOn: (Array.isArray(up.top) ? up.top : []).slice(0, 6).map(pick),
      mightNotKnow: (Array.isArray(up.you_might_not_know) ? up.you_might_not_know : []).slice(0, 4).map((x) => str(x, 240)).filter(Boolean),
      reliedOnBy: (Array.isArray(down.industries) ? down.industries : []).slice(0, 5).map(pick),
      otherBusinessesPct: num(down.buyers?.other_industries_share_pct),
      finalBuyers: (Array.isArray(down.buyers?.final) ? down.buyers.final : []).slice(0, 6).map((f) => ({ label: str(f?.label, 80), pct: num(f?.share_of_output_pct) })),
    };
  });
  const uses = (Array.isArray(d.services_you_use) ? d.services_you_use : []).slice(0, 4).map((s) => ({
    said: str(s?.you_said, 60),
    industry: industry(s?.industry),
    spend: (Array.isArray(s?.what_businesses_like_yours_spend) ? s.what_businesses_like_yours_spend : []).slice(0, 3).map((x) => ({ for: str(x?.for, 120), directCents: num(x?.direct_cents_per_dollar), totalCents: num(x?.total_cents_per_dollar) })),
    ifProviderStops: str(s?.if_a_provider_in_it_stops, 300) || null,
  }));
  const questions = (Array.isArray(d.questions) ? d.questions : [])
    .filter((q) => q && typeof q.question === "string" && Array.isArray(q.options) && q.id !== "state")
    .slice(0, 2)
    .map((q) => ({ id: str(q.id, 30), q: str(q.question, 120), options: q.options.slice(0, 6).map((o) => str(o, 60)), why: str(q.why, 200) || null }));
  return {
    summary: str(d.answer, 1200),
    work,
    uses,
    watchlist: (Array.isArray(d.watchlist) ? d.watchlist : []).slice(0, 6).map((w) => ({ industry: industry(w), why: str(w?.why, 160) })).filter((w) => w.industry),
    notUnderstood: (Array.isArray(d.understood?.not_understood) ? d.understood.not_understood : []).slice(0, 4).map((x) => str(typeof x === "string" ? x : x?.text, 80)).filter(Boolean),
    questions,
    standing: "National industry averages from the ABS 2023-24 input-output tables, not facts about your own business.",
    sources: (Array.isArray(d.sources) ? d.sources : []).slice(0, 8).map((s) => ({ name: str(s?.name, 160), url: typeof s?.url === "string" && /^https:\/\//.test(s.url) ? s.url.slice(0, 300) : null, sha256: typeof s?.sha256 === "string" ? s.sha256.slice(0, 64) : null })),
  };
}

/** #7052 asks "What do you sell or do for work?" when the words name no industry. The answer is more of the person's
 *  own words, so it is read with them rather than as an option. */
export function tableText(text, answers = []) {
  const more = answers.filter((a) => /^What do you sell or do for work\?$/i.test(String(a?.q || "").trim()) && typeof a.a === "string" && a.a.trim()).map((a) => a.a.trim());
  return [text, ...more].join(". ");
}

/** Asks #7052 through Telegraph. The person's words go in the request body, never in a web address. */
export async function tablesFor({ text, answers = [], env = process.env }) {
  const payload = { text: tableText(text, answers), ...tableAnswers(answers) };
  const r = await ask(MINERS.supplyChain, payload, { question: "What do the ABS input-output tables say this person relies on?", env, timeout: 12_000 });
  r.provenance.optional = true;
  let tables = null;
  try {
    tables = r.ok ? readTables(r.data) : null;
  } catch {
    tables = null;
  }
  return { tables, call: r.provenance, why: tables ? null : r.ok ? "Its answer could not be read" : "It did not answer" };
}
