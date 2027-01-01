// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, January 2027. See CHANGES.md.
// "Watch how it works" in a real browser, with the production headers. YouTube is answered here, so nothing depends on
// the network and nothing is sent to it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { start } from "./serve.mjs";
import { VIDEO } from "../public/watch.js";

const server = await start(0);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const YOUTUBE = /^https:\/\/([\w-]+\.)*(youtube|youtube-nocookie|youtu|ytimg|googlevideo)\.(com|be)\//;

async function open({ width, height, theme }) {
  const phone = width < 900;
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, isMobile: phone, hasTouch: phone, reducedMotion: "reduce" });
  await context.addInitScript((t) => localStorage.setItem("cascade-theme", t), theme);
  const asked = [];
  await context.route(YOUTUBE, (r) => {
    asked.push({ url: r.request().url(), referer: r.request().headers().referer });
    return r.fulfill({ contentType: "text/html", body: "<!doctype html><title>stand-in player</title><p>player" });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  await page.goto(`${base}/live`, { waitUntil: "domcontentloaded" });
  await page.locator("#hacks a.case").first().waitFor();
  await page.waitForTimeout(900);
  return { context, page, asked, errors, phone };
}
const sideways = (page) => page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll("#scroll, #modal[open]")].map((e) => e.scrollWidth - e.clientWidth)));
const gone = async (page) => {
  await page.waitForFunction(() => !document.querySelector("#modal").open && !document.querySelector("iframe"));
};
// Every accessibility rule, on the screen as it stands.
const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const clean = async (page, where) => {
  await page.evaluate(axe);
  assert.deepEqual(await page.evaluate(async () => (await window.axe.run(document)).violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target.join(" "))])), [], where);
};
const focused = (page) => page.evaluate(() => document.activeElement?.id || document.activeElement?.className);

try {
  for (const [width, height] of [[320, 568], [360, 640], [390, 844], [1280, 800]])
    for (const theme of ["light", "dark"]) {
      const where = `${width}x${height} ${theme}`;
      const { context, page, asked, errors, phone } = await open({ width, height, theme });
      assert.deepEqual([asked.length, await page.locator("iframe").count()], [0, 0], `${where}: nothing of YouTube before the press`);
      const button = page.getByRole("button", { name: `Watch how it works ${VIDEO.length}`, exact: true });
      assert.equal(await button.count(), 1, where);
      assert.match(await button.innerText(), /Watch how it works\s+3 min/);
      // Under the heading's lead and above the hacks, on the page and for a screen reader alike.
      assert.ok(await page.evaluate(() => [".hacks-lead .lead", ".watch-btn", "#hacks"].map((q) => document.querySelector(q)).every((e, i, all) => !i || all[i - 1].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)), where);
      assert.ok(await sideways(page) <= 0, `${where}: no sideways scrolling`);
      await clean(page, `${where}: the home screen`);

      for (const way of ["button", "Escape", "outside"]) {
        if (way === "Escape") {
          await button.focus();
          await page.keyboard.press("Enter");
        } else await button.click();
        await page.locator("#modal[open] iframe").waitFor();
        assert.equal(await page.locator("iframe").count(), 1, `${where}: one player`);
        assert.deepEqual(
          await page.locator("iframe").evaluate((f) => [f.getAttribute("src"), f.getAttribute("referrerpolicy"), f.getAttribute("allow"), f.allowFullscreen, f.title]),
          [VIDEO.embed, "strict-origin-when-cross-origin", "autoplay; encrypted-media; fullscreen; picture-in-picture", true, `${VIDEO.title}, video`],
        );
        assert.equal(await page.getByRole("dialog", { name: VIDEO.title }).count(), 1, `${where}: the popup is named`);
        const out = page.getByRole("link", { name: "Open on YouTube" });
        assert.deepEqual([await out.getAttribute("href"), await out.getAttribute("target"), await out.getAttribute("rel")], [VIDEO.watch, "_blank", "noopener noreferrer"]);
        const [player, popup] = [await page.locator("iframe").boundingBox(), await page.locator("#modal").boundingBox()];
        assert.ok(Math.abs(player.width / player.height - 16 / 9) < 0.02, `${where}: 16:9 (${player.width}x${player.height})`);
        assert.ok(player.width >= popup.width - 44, `${where}: as wide as the popup (${player.width} of ${popup.width})`);
        assert.ok(await sideways(page) <= 0, `${where}: no sideways scrolling with the video open`);
        if (way === "button") await clean(page, `${where}: the popup`);
        if (way === "button") await page.locator("#modal").getByRole("button", { name: "Close" }).click();
        else if (way === "Escape") await page.keyboard.press("Escape");
        else await page.mouse.click(4, 4);
        await gone(page);
        assert.match(await focused(page), /watch-btn/, `${where}: closed by ${way}, the keyboard is back on the button`);
      }
      // The page sends no referrer, so the one the player got comes from the iframe alone.
      assert.ok(asked.length >= 1 && asked.every((r) => r.url === VIDEO.embed && r.referer === `${base}/`), `${where}: ${JSON.stringify(asked[0])}`);

      // The same from the phone's "More" menu. The computer's side menu has no room for it.
      if (phone) {
        await page.getByRole("button", { name: "More", exact: true }).click();
        await page.locator("#watch-item").click();
        await page.locator("#modal[open] iframe").waitFor();
        assert.equal(await page.locator("iframe").count(), 1);
        await page.keyboard.press("Escape");
        await gone(page);
        assert.equal(await focused(page), "menu-btn", `${where}: back on "More"`);
      } else assert.equal(await page.locator("#watch-item").isVisible(), false, where);
      assert.deepEqual(errors, [], where);
      await context.close();
    }

  // A phone on its side: the whole popup fits, with nothing to scroll.
  for (const [width, height] of [[568, 320], [640, 360], [844, 390]]) {
    const { context, page } = await open({ width, height, theme: "light" });
    await page.locator(".watch-btn").evaluate((b) => b.click());
    await page.locator("#modal[open] iframe").waitFor();
    const over = await page.locator("#modal").evaluate((d) => [d.scrollHeight - d.clientHeight, d.scrollWidth - d.clientWidth, Math.round(d.getBoundingClientRect().bottom - innerHeight)]);
    assert.ok(over.every((n) => n <= 0), `${width}x${height}: the popup overflows by ${over}`);
    await context.close();
  }

  // The phone drawer at every height, the lowest included.
  {
    const { context, page } = await open({ width: 390, height: 844, theme: "light" });
    const snap = () => page.locator("#sheet").getAttribute("data-snap");
    const grip = page.locator(".sheet-grip");
    const press = async (key, want) => {
      await grip.press(key);
      await page.waitForFunction((w) => document.querySelector("#sheet").dataset.snap === w, want);
      await page.waitForTimeout(400);
    };
    // The main screen opens the drawer part way up. Take it to the top, then check each height on the way down.
    for (let i = 0; i < 3; i++) await grip.press("ArrowUp");
    await page.waitForFunction(() => document.querySelector("#sheet").dataset.snap === "full");
    for (const [key, size] of [[null, "full"], ["ArrowDown", "half"], ["ArrowDown", "peek"]]) {
      if (key) await press(key, size);
      await page.locator(".watch-btn").click();
      await page.locator("#modal[open] iframe").waitFor();
      await page.keyboard.press("Escape");
      await gone(page);
      assert.deepEqual([await snap(), await focused(page)], [size, "btn outline watch-btn"], `the drawer at ${size}`);
    }
    // All the way down only the handle and the menu show, so the menu is the way to the video.
    await press("ArrowDown", "low");
    assert.equal(await page.locator(".watch-btn").isVisible(), false);
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page.locator("#watch-item").click();
    await page.locator("#modal[open] iframe").waitFor();
    await page.keyboard.press("Escape");
    await gone(page);
    assert.deepEqual([await snap(), await focused(page)], ["low", "menu-btn"]);
    await context.close();
  }
  console.log("Watch how it works journeys passed: 320, 360, 390 and 1280 px in both themes, on its side, and every drawer height");
} finally {
  await browser.close();
  server.close();
}
