# Cascade release check: 28 December 2026

This is a release review, not a pass certificate. The initial production observations refer to the [community application](https://telegraph-cascade-community.vercel.app/). The separate local trial and replay identify their revisions. The integration branch now includes upstream through 146631a, including #19, #22, #23 and #26. Verify the deployed revision before repeating the checks.

## Live testnet trial, 28 December

[Four returned receipts and redacted results](cascade-trial-296.json) cover two
questions on the integration branch, not a deployed preview. Local Cascade
functions at `a16ca46` used Telegraph escrow once per provider: 0.01 test USDC
each, 0.04 total. No direct fallback, refresh, local conditions or paid retry.
Each returned miner, intent and amount matched. At capture, epoch 296 had no
published block. A receipt is not proof of settlement or of the answer's truth.

[Follow-up at 19:55 UTC](cascade-deliveries-296.json): in epoch 297, all four
public epoch 296 delivery records returned HTTP 200. Each matched the original
hash, miner, intent and amount. The initial 404s remain in the capture. This
checks published delivery, not a separate payout or independent corroboration.

- **Check a report.** Fourcast 6309 found a [secondary article](https://www.pk-sharma.com/briefing/endeavour-group-asx-woolworths-third-party-cyber-impact)
  quoting [Endeavour's disclosure](https://announcements.asx.com.au/asxpdf/20261210/pdf/077phyf9nbjsc8.pdf).
  The disclosure says some systems were affected, trading continued and there
  was no material financial impact to date. Two URLs, one underlying source.
  Cognivern 6898 scored the wording 9.6/10: the 11-word summary named Endeavour
  Group and was under 45 words. That is not an incident probability.
- **Start from a situation.** A fictional theatre lighting rental business did
  not mention fuel, road access, charging or spare parts. AsuraProof 6861
  suggested all four. Ask how the business moves equipment before assuming it
  has a fleet. A bank named by a model does not establish a customer relationship.
  Miner 6274 returned malformed JSON. The [original result](screens/partial-before.png)
  had just one usable answer. In the [offline replay](screens/partial-after.png)
  at `12a764c`, six suggestions from the intact first list, including booking and
  inventory software, appeared separately without adding providers, routes or
  votes. The replay did not spend or change the original record.

### From an incident to an earnings estimate

1. [4 December](https://announcements.asx.com.au/asxpdf/20261204/pdf/077gx3xp5414tp.pdf):
   Woolworths reported unauthorised database access. Its database held about
   14 million records, not necessarily that many affected people. Customers
   could still shop online and in stores. Do not attribute the sales loss here.
2. [8 December incident, reported 14 December](https://announcements.asx.com.au/asxpdf/20261214/pdf/077t1md67r9rgq.pdf):
   Woolworths isolated systems. Online sales stopped and distribution was
   disrupted, although stores traded and distribution centres stayed open.
   It reported about A$180 million less in group sales through 13 December,
   **including** A$140 million in Australian Food (`f48` on the saved map).
3. [15 December supplier disclosure](https://announcements.asx.com.au/asxpdf/20261215/pdf/077vcyp89z1rc9.pdf):
   Inghams said disrupted ordering and distribution affected production and
   supply (`f60`). It withdrew full-year guidance and **estimated** an
   A$10-20 million impact on operating earnings (EBIT post AASB 16) for the
   half ending 26 December (`f24`). Lower volume, more waste and wholesale
   weakness were assumptions (`f61`), not separately measured losses.

Do not add those amounts: one component is inside the group total, and a
supplier's earnings estimate is not the retailer's lost sales. These steps
come from the original announcements, not new miner deliveries. Watch order
volumes, spoilage and the supplier's results expected 25 February 2027 before
replacing the estimate with a reported outcome.

## What was checked

The [original brief](https://discord.com/channels/1438396125609463881/1584592876313120849/1584593100708249701)
lists eleven capabilities, followed by the complete lifecycle and Telegraph execution.
The [prototype](https://sites.google.com/view/telegraph-cascade/full-page-embed)
is an interaction reference, not a source of incident facts. The
[quality requirements](https://discord.com/channels/1438396125609463881/1584592876313120849/1584594553783058576)
apply to every row.

| Requirement | Observed or implemented | Still to demonstrate before sign-off |
| --- | --- | --- |
| 4.1 Map | Opened the [Australia Post map](https://telegraph-cascade-community.vercel.app/affected?id=au-auspost-edi). It separates possible exposure from confirmed harm. | Test menu persistence and unknown locations on the merged phone and desktop views. An office is not the site of an outage. |
| 4.2 Multiple orders | The stored Woolworths finding `f16` generated two answered follow-ups. Stored maps reported confirmed depth 0 or 1. | Demonstrate a new multi-step live chain. Do not count the length of a supplier path as confirmed harm. Check that exhausting money or time leaves work visibly deferred. |
| 4.3 Common dependencies | The Woolworths graph includes shared services such as Akamai and Microsoft. | Confirm a shared service alone never turns another customer into a victim. Inspect the actual service, not just a brand match. |
| 4.4 Scenarios | The simulation API advertises three cases. Personal cases and switched-demand estimates are branch changes. | Change each assumption, compare the map and text, then close the simulation. The incident, facts and loss totals must be unchanged. Unknown likelihood is not zero. |
| 4.5 Money | Production finding `f36` incorrectly repeats the group total for Australian Food. The branch corrects labelled components on ingestion and read. | Verify the separation of the two December incidents. Do not add a component to its total or infer a competitor's gain from a reported loss. Check an independent price or volume source before calling a scenario observed. |
| 4.6 Autonomous updates | The [signals feed](https://telegraph-cascade-community.vercel.app/api/signals) reported a run at 05:51 UTC. The index lists two investigated discoveries. | Observe a new disclosure from initial discovery through a later scheduled update, including a meaningful change on a return visit. |
| 4.7 Evidence | Across nine maps, no non-method finding lacked a matching question and no finding lacked both an evidence entry and a verification description. This checks structure, not truth. | Inspect conflicting answers, unreadable sources, reused calls, rejected quotes and missing answers in the UI. A second read by the same reader is not independent confirmation. |
| 4.8 Live, simulate, replay | The target list included AWS Sydney and Port of Melbourne. A [12 December replay](https://telegraph-cascade-community.vercel.app/api/cascade?id=au-woolworths-dc&as_of=2026-12-12) returned 54 findings, none with a later `publishedAt`. | Repeat with a new incident. Check undated material, inputs, links, quotes, share prices and predictions too. A date-field check alone cannot exclude hindsight. |
| 4.9 Historical accuracy | Recomputed the mean squared probability error on 16 resolved outcomes: **0.0660**, slightly worse than repeating the previous result (**0.0625**). 18 unresolved entries were not scored. | Observe a new forecast settle with dated evidence and the earlier version still available. This small regional backtest does not measure personal risk or rate every miner. |
| 4.10 My Footprint | Production still opened with a company and supplier form. The proposed stack accepts a plain description. | Try a new activity without naming a provider. Check that a proposed supplier stays a suggestion and that the user can reject a bad assumption. Test a government service too. |
| 4.11 Human and agent access | REST returned versioned graphs. The repository defines agent tools; the [webhook endpoint](https://telegraph-cascade-community.vercel.app/api/webhooks) returns sample deliveries. | Compare one version across UI, REST and an authorised agent client. Verify an actual signed delivery to an authorised receiver. A sample is not delivery. Check coverage of the new personal flows separately. |
| 5 Complete lifecycle | A saved investigation connects evidence, follow-up questions, providers and receipts. | Run discovery, reassessment and delivery end to end on the merged release. Compare what changed and what stayed unknown. |
| 6 Telegraph | Two of nine published maps had successful `telegraph-key` calls with receipts. The remaining seven contained direct or public data, not evidence of Telegraph execution. | The branch trial above is separate. All four matched public delivery records. Repeat on a deployed build only with approval. Never relabel a direct fallback as a Telegraph answer. |

## A reproducible production trace

Read the [Woolworths graph, version bf234a7c6a4b](https://telegraph-cascade-community.vercel.app/api/cascade?id=au-woolworths-dc&version=bf234a7c6a4b).
It has 45 distinct receipt hashes for successful, non-reused Telegraph calls.
There was also one unsuccessful Telegraph call and seven reused direct calls.
The receipt alone is not a correctness check.

1. Find the question "What did organisations linked to Woolworths Group report after the incident?"
   Miner 7039 returned a finding about Endeavour Group. The [epoch 293 delivery](https://devnode.telegraphprotocol.com/v1/blocks/293/deliveries/0x7b27096c097e69d666c18d584f2886c75548751f90a54434370a71a92f2d5b5e)
   returned the matching hash. Inspect the [cited ASX notice](https://announcements.asx.com.au/asxpdf/20261210/pdf/077phyf9nbjsc8.pdf)
   separately. `sameReader: true` is not a second opinion.
2. Follow `f16` to `q9` (7054, subsequent ASX disclosures) and `q10` (7039,
   suppliers and customers). Both questions were answered. The saved graph also
   contains open questions; an answered follow-up does not close every branch.
3. Contrast the Australia Post record: postal services continued. A queue at
   another carrier is a **what-if**, not an observed consequence of that incident.
4. Compare `f36` with the quote on the origin's `f107` money entry from
   [Woolworths' 14 December announcement](https://announcements.asx.com.au/asxpdf/20261214/pdf/077t1md67r9rgq.pdf).
   The cited text gives about A$180 million in lost group sales for 8 to 13
   December, **including** about A$140 million in Australian Food. The old
   parser took the first figure twice. The branch matches the division label
   in a multi-amount quote and leaves ambiguous matches unquantified. This is
   a correction to extraction, not a new independent verification of the source.

## Local results and release order

The following offline checks preceded the paid trial. They used scripted replies, not evidence that
live providers will discover the same dependencies. The checks overlap; do not
add the totals together.

- 75/75 checks passed across situations, cases, conditions, graph rules,
  investigations and ripple paths, plus the offline API checks.
- The final focused pass was 106/106:
  `node --test --test-concurrency=1 tools/ripples.test.mjs tools/cascade.test.mjs tools/find.test.mjs tools/land.test.mjs tools/answers.test.mjs tools/simulate.test.mjs tools/next.test.mjs tools/standing.test.mjs`.
- In a scripted incident, a connected frontier beyond six steps generated
  another question. A disconnected path did not. Separate tests check cycles,
  failed evidence and shared services. These are not confirmed losses.
- In the reverse direction a fictional ticket printer and courier were matched
  to a separate logistics incident. The scenario reached festival attendees.
  With 80 usual orders, capacity 100 and 35 extra each day for three days,
  the queue is 45. At 20 spare per day it takes three more days to clear.
  Eight orders a day at an assumed A$0.50 extra would cost A$12. A queue
  clearing time is not a promised delivery date for an individual order.
- Targeted Chrome checks at 360x800 and 1280x850 covered the incident
  shortcut, search handoff without submission, named route, changing queue,
  surcharge and restoration of the real map. Desktop also checked menu
  persistence across reload. The isolated browser suite later passed across four sizes and two themes.
  This is not a participant test or verification of the deployed build.

The upstream situation and budget changes are now included. The optional domain check is separate from the general questions. Automatic industry comparisons here cover banking,
postal/logistics and food supply, not all industries. Manually modelling a
switch never establishes a real alternative, a loss or a probability.

After maintainer preview approval, run the repository gates on the integrated
revision. With a separately approved site budget, try one new, non-private
description through `POST /api/situation` (up to 0.09 test USDC including local conditions, or 0.11 with a website, on this
revision). Do not trigger an
incident refresh under this allowance: it has its own variable reservation.
Record the deployed revision, actual costs, dated answers, transport and
receipts. A direct response or cache hit is not a new Telegraph delivery.

## Check a reported effect (opt-in)

An affected page with eligible findings carries a "Check a reported effect" box listing the saved
public reports that are eligible to be checked again. Nothing is sent until the
reader picks a report and presses "Check this report". One press sends at most
two Telegraph calls (Fourcast #6309 looks for a published passage, Cognivern
#6898 scores the wording), capped at 0.02 test USDC of the site budget, each
call capped at half of that. The map version must still be current, only the
report's own words and the public question are sent (never the reader's
personal text), answers are not served from cache, and a result no miner can
confirm is shown as unconfirmed, not false. The saved map is never changed.

Manual QA: on an incident page open the box, confirm opening it and switching
the report sends nothing, then press the button once. Check that the result
states what each check does and does not mean (a matching passage is not
independent confirmation when it is the same page; the wording score is not a
probability or a check of the facts), that "What was checked and by whom"
names both miners with their calls, and that navigating away and back shows
the same result without a second request. Without a Telegraph key the box
still lists the reports and links their original sources, with no button.

## Unguided usability check (not yet run)

Recruit people who have never used Cascade. Use the merged build and a fresh
browser profile. Give each person just one starting point, not a walkthrough:
an incident they have not seen, or a short description of their own work without
private names. Do not point at controls, supply a provider, or suggest a result.
Obtain consent before observing. Use a test budget approved by the host.

After they have explored, ask: "What happened? What difference might it make to
you? What could happen next? What would you check or do? What made you trust or
doubt that?" Ask them to show where they found each answer. Record the build,
device, first action, where they got stuck, whether they needed help, and any
assumption mistaken for fact. Avoid collecting their raw personal description.
Repeat from the other direction with a different person. Record failures as well
as successes; automated checks and team members do not count as participants.
