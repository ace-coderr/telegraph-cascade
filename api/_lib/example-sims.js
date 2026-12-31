// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// The built-in what-if examples: which requests are one of them, and how a saved result says when its "now" was read.
import { SIM_EXAMPLES } from "../../public/simulate.js";

// Raised when a simulation comes to something else, so that a result saved before is never shown again, not even at the
// day's limit. 2: one organisation is counted once, however it is spelt.
export const SIM_VERSION = 2;

/** The file a request's result is kept in, when it is exactly one of the page's examples; otherwise null. */
export function builtInExample({ target, durationHours, scenario, contract = "", states = [], backupHours = 0 }) {
  if (contract || states.length || Number(backupHours)) return null;
  const x = SIM_EXAMPLES.find((e) => e.target === target && e.hours === Number(durationHours) && e.scenario === scenario);
  return x ? `cascade/examples/sim-v${SIM_VERSION}-${x.target.replace(/[^a-z0-9]+/g, "-")}-${x.hours}-${x.scenario}.json` : null;
}

const read = (at) => `${at.slice(11, 16)} UTC on ${new Date(at).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`;
/** The result as it is shown. A saved one says when it was saved, and why it is not newer. A port's waiting time is
 *  "now": it says when it was read, and is left out of a result more than a day old. */
export function datedSim(result, { at, why, isNew }) {
  const out = { ...result, ...(isNew ? {} : { saved: { at, ...(why ? { why } : {}) } }) };
  const port = result.portConditions;
  if (!port) return out;
  const isNow = (line) => line.includes(") before this what-if:") || (port.caveats || []).includes(line);
  if (why) {
    delete out.portConditions;
    out.assumptions = result.assumptions.filter((line) => !isNow(line));
  } else out.assumptions = result.assumptions.map((line) => line.replace(") before this what-if:", `) before this what-if, read at ${read(at)}:`));
  return out;
}
