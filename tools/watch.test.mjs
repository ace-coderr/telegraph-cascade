// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, January 2027. See CHANGES.md.
// The security headers let in the tutorial's player and nothing else from YouTube.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PLAYER = "https://www.youtube-nocookie.com";
const vercel = Object.fromEntries(JSON.parse(readFileSync("vercel.json", "utf8")).headers[0].headers.map((h) => [h.key, h.value]));
const pages = Object.fromEntries(
  readFileSync("public/_headers", "utf8")
    .split("\n")
    .filter((l) => l.startsWith("  "))
    .map((l) => [l.slice(2, l.indexOf(":")), l.slice(l.indexOf(":") + 2).trim()]),
);
const rules = Object.fromEntries(vercel["Content-Security-Policy"].split("; ").map((r) => [r.split(" ")[0], r.split(" ").slice(1).join(" ")]));

test("the two header files say the same", () => {
  assert.deepEqual(pages, vercel);
});

test("only the player may be framed, and nothing else was let in", () => {
  assert.equal(rules["frame-src"], PLAYER);
  assert.deepEqual(
    Object.entries(rules).filter(([, v]) => /youtu|ytimg|google/i.test(v)),
    [["frame-src", PLAYER]],
  );
  assert.equal(rules["default-src"], "'none'");
  assert.equal(rules["frame-ancestors"], "'none'");
  assert.equal(vercel["X-Frame-Options"], "DENY");
  assert.equal(vercel["Referrer-Policy"], "no-referrer");
});
