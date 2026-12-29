// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// The examples on Simulate are the first thing a newcomer presses, so each has to give a real answer.
import test from "node:test";
import assert from "node:assert/strict";
import { detonate, targets } from "../api/_lib/detonate.js";
import { SIM_EXAMPLES, answer, groups } from "../public/simulate.js";

test("each example names something Cascade can simulate, for a length and case the form offers", () => {
  const known = targets();
  assert.equal(new Set(SIM_EXAMPLES.map((x) => x.label)).size, SIM_EXAMPLES.length);
  for (const { label, target, hours, scenario } of SIM_EXAMPLES) {
    assert.ok(known.some((t) => t.id === target), label);
    assert.ok([24, 168, 720].includes(hours) && ["best", "baseline", "worst"].includes(scenario), label);
  }
});

// Who would feel it is read from live services. One that does not answer says nothing about the example, so it is skipped.
for (const { label, target, hours: durationHours, scenario } of SIM_EXAMPLES)
  test(label, { skip: process.env.CASCADE_OFFLINE === "1" }, async (t) => {
    const r = await detonate({ target, durationHours, scenario, env: {} });
    const silent = r.calls.filter((c) => !c.ok).map((c) => `#${c.miner?.id}`);
    if (silent.length) return t.skip(`${silent.join(", ")} did not answer`);
    assert.ok(groups(r).hit.length >= 3, `only ${groups(r).hit.length} would feel it`);
    assert.match(answer(r)[0], /would feel it/);
  });

test("a provider is not listed among the companies that use it", () => {
  const providers = targets().filter((t) => t.kind === "provider");
  assert.ok(providers.length > 3);
  for (const t of providers) assert.ok(!t.domains.some((d) => d.name.toLowerCase() === t.name.toLowerCase()), t.name);
});
