// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
// Which miners "My situation" asks for an opinion, and in what order. Each miner's number, endpoint and builder is
// in capabilities.js; this is the only place that says which of them is asked and which stands in for which.
// Nothing else in Cascade names one of these miners by its number.
import { MINERS } from "./capabilities.js";

export const OPINIONS = {
  // Both are asked at the same time, with the same question. They are from different builders, so that where they
  // agree means something. The first is "the first AI service" on the page and the second is "the second".
  primaries: [MINERS.opinion, MINERS.secondOpinion],
  // Asked once, and only when one of the two above gave nothing that could be read. Its answer stands in for that
  // one, so the visitor still has two answers to compare. It is never asked twice, and nothing is asked in its place.
  fallback: MINERS.spareOpinion,
};
