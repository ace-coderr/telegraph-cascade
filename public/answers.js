// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// Who answered what: every question a map asked, the provider it went to, what came back and what stands behind it.
// All of it is read from the saved map. Only a provider's own test results on Telegraph are fetched, when it is opened.

export const isPublicData = (c) => c.transport === "public-data";
export const sourceName = (c) => (c.miner?.slug || c.provider || "Data source").replace(/ \(.*\)$/, "");

/** A call saved twice in a map is one call. */
export const onceEach = (calls) => [...new Map((calls || []).map((c) => [c.id || c, c])).values()];

/** Plain summary shown beside a Telegraph receipt link, e.g. "Paid 0.01 test USDC · Epoch 293". */
export function receiptSummary(c) {
  if (!c) return "";
  const rawCost = Number.isFinite(c.costUsd) && c.costUsd > 0 ? c.costUsd : Number.isFinite(Number(c.receipt?.amount_uusdc)) && Number(c.receipt.amount_uusdc) > 0 ? Number(c.receipt.amount_uusdc) / 1e6 : null;
  const epoch = Number.isSafeInteger(c.receipt?.epoch_id) ? c.receipt.epoch_id : Number.isSafeInteger(c.telegraphEpoch) ? c.telegraphEpoch : null;
  const parts = [];
  if (rawCost != null) parts.push(`Paid ${Math.round(rawCost * 100) === rawCost * 100 ? rawCost.toFixed(2) : rawCost} test USDC`);
  if (epoch != null) parts.push(`Epoch ${epoch}`);
  return parts.join(" · ");
}

/** Short plain-language note when a receipt's registered Telegraph Intent differs from the question asked. */
export function receiptIntentNote(intent, question = "") {
  const i = String(intent || "").trim();
  const q = String(question || "");
  if (!i) return null;
  if (i === "DNS_RECORD_LOOKUP_GENERAL" && !/\b(dns|domain|name\s*server|hosting|shared\s+(infrastructure|provider|service))\b/i.test(q)) {
    return "The raw proof lists this provider's registered Telegraph Intent (DNS_RECORD_LOOKUP_GENERAL), even though this question was about company links or reports.";
  }
  if (i === "STOCK_PRICE_ASX_EQUITY" && !/\b(share|stock|price|close|asx|move)\b/i.test(q)) {
    return "The raw proof lists this provider's registered Telegraph Intent (STOCK_PRICE_ASX_EQUITY), even though this question used one of its other routes.";
  }
  if (i === "URL_SCAN_VERDICT" && !/\b(url|safe|phish|malware|verdict|visit)\b/i.test(q)) {
    return "The raw proof lists this provider's registered Telegraph Intent (URL_SCAN_VERDICT), even though this question checked shared vendors.";
  }
  return null;
}

/** Plain explanation for maps whose providers were read directly before Telegraph receipts were turned on. */
export function noReceiptsNote(g) {
  const calls = onceEach(g?.calls).filter((c) => !isPublicData(c));
  if (!calls.length) return null;
  const hasReceipt = calls.some((c) => Boolean(c.receiptUrl || c.receipt?.receipt_hash));
  if (hasReceipt) return null;
  return "This map has no Telegraph receipts yet because its providers were read directly before Telegraph receipts were turned on. Receipts will appear once it is rebuilt through Telegraph.";
}

/** Plain display title for a provider card (plain name first; slug stays underneath). */
export function providerTitle(p, capabilities = []) {
  const cap = (capabilities || []).find((x) => (p.id && x.id === p.id) || (p.name && x.slug === p.name));
  return cap?.name || p.title || p.name || "Data source";
}

/** One entry per provider, most asked first. */
export function answersBy(g) {
  const questionOf = new Map((g.questions || []).flatMap((q) => (q.callIds || []).map((id) => [id, q])));
  const by = new Map();
  for (const c of onceEach(g.calls).filter((x) => !isPublicData(x))) {
    const name = sourceName(c);
    const p = by.get(name) || { name, title: c.miner?.name || null, id: c.miner?.id || null, builder: c.miner?.builder || null, intents: [], calls: 0, ok: 0, asked: [] };
    if (!p.title && c.miner?.name) p.title = c.miner.name;
    p.calls += 1;
    if (c.ok !== false) p.ok += 1;
    if (c.intent && !p.intents.includes(c.intent)) p.intents.push(c.intent);
    const q = questionOf.get(c.id);
    // A question can go to two providers, but its answer is one line, so it is shown only where one provider was asked.
    const answer = q && q.callIds.length === 1 ? q.answer : null;
    p.asked.push({
      question: c.question || q?.text || "",
      ok: c.ok !== false,
      error: c.ok === false ? c.error || "It did not answer" : null,
      answer: c.ok === false ? null : answer || null,
      receiptUrl: /^https:\/\//.test(c.receiptUrl || "") ? c.receiptUrl : null,
      receiptSummary: /^https:\/\//.test(c.receiptUrl || "") ? receiptSummary(c) : "",
      intentNote: /^https:\/\//.test(c.receiptUrl || "") ? receiptIntentNote(c.intent, c.question || q?.text || "") : null,
      facts: (g.findings || []).filter((f) => f.callId === c.id).map((f) => ({ statement: f.statement, status: f.status, evidence: (f.evidence || []).find((e) => /^https:/.test(e?.url || "")) || null, check: f.verification || null })),
    });
    by.set(name, p);
  }
  return [...by.values()].sort((a, b) => b.calls - a.calls);
}

/** Questions the map raised that no provider could answer. */
export const unanswered = (g) => (g.questions || []).filter((q) => q.status === "open" && !(q.callIds || []).length).map((q) => q.text);

/** How Telegraph's own test of a provider went, in plain words. `miner` is what /api/miners/{id} returns. */
export function testWords(miner, intents = []) {
  const rows = (miner?.validation || []).filter((v) => !intents.length || intents.includes(v.intent_id));
  if (!rows.length) return ["Telegraph shows no test for the kind of question asked here."];
  return rows.map((v) => {
    if (v.state === "approved" && v.graded) return `Telegraph tested it with ${v.graded} ${v.graded === 1 ? "question" : "questions"} of this kind and it passed ${v.passed}.`;
    if (v.state === "approved") return "Telegraph approved it for this kind of question, with no graded answers shown.";
    if (v.state === "inconclusive") return "Telegraph's test of it was inconclusive, so it has no score for this kind of question.";
    if (v.state === "not_queued") return "Telegraph has not tested it for this kind of question.";
    if (v.state === "rejected") return `Telegraph's test did not approve it for this kind of question${v.graded ? `: it passed ${v.passed} of ${v.graded}` : ""}.`;
    return "Telegraph's test of it has not finished.";
  });
}
