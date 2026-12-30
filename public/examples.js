// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// The examples a visitor can run with one press. The page shows them, and the server keeps the answers to the
// example sentences for a day (api/_lib/saved-answers.js), so both read this one list.
import { SIM_EXAMPLES, FREE_SIM_EXAMPLE } from "./simulate.js";

/** What people say they do. The first two are on the main screen, the others under "More examples". */
export const SITUATION_EXAMPLES = [
  "I run a small cafe in Hobart",
  "I deliver parcels around Geelong in my own van",
  "I sell strawberries at a roadside stand in Western Australia",
  "I run a hair salon in Adelaide and most people pay by card",
];

/** True for one of the sentences above exactly as written, with no website and no answers added. */
export const isExample = ({ text, answers, domain }) => !answers?.length && !domain && SITUATION_EXAMPLES.includes(text);

export const situationExample = (words) => ({ key: `mine:${words}`, route: "footprint", icon: "pin", words });
export const simExample = ({ ask, target, hours, scenario, states }) => ({ key: `sim:${target}`, route: "detonate", icon: "bolt", words: ask, target, hours, scenario, ...(states ? { states, free: true } : {}) });

const shortName = (organisation) => organisation.replace(/ (Group|Limited|Ltd)$/i, "");

/** The examples about a hack, made from the live incident list, so that none names a hack that is not there.
 *  A hack with a published amount comes first. One that has nothing to show gets no example. */
export function hackExamples(incidents = []) {
  const priced = incidents.find((i) => i.stats?.quantified > 0);
  const reached = priced?.stats.affected > 0 ? priced : incidents.find((i) => i.stats?.affected > 0);
  const followed = priced || reached || incidents[0];
  const at = (route, incident, icon, words) => ({ key: `${route}:${incident.id}`, route, icon, words, incidentId: incident.id });
  return {
    affected: reached ? at("affected", reached, "graph", `Who did the ${shortName(reached.organisation)} hack reach?`) : null,
    loss: priced ? at("money", priced, "coin", `What has the ${shortName(priced.organisation)} hack cost?`) : null,
    sources: followed ? at("providers", followed, "list", "Check a claim's sources") : null,
  };
}

/** The main screen: five to start with, and the rest. */
export function mainExamples(incidents) {
  const hacks = hackExamples(incidents);
  const [cafe, van, ...others] = SITUATION_EXAMPLES.map(situationExample);
  const aws = SIM_EXAMPLES.find((x) => x.target === "provider:aws-sydney");
  return {
    first: [cafe, van, simExample(aws), hacks.affected, hacks.loss].filter(Boolean),
    more: [...others, ...SIM_EXAMPLES.filter((x) => x !== aws).map(simExample), hacks.sources].filter(Boolean),
  };
}

/** What can still be tried when today's runs are used up: none of these asks anyone. */
export function freeExamples(incidents) {
  const { affected, loss } = hackExamples(incidents);
  return [affected, loss, simExample(FREE_SIM_EXAMPLE)].filter(Boolean);
}
