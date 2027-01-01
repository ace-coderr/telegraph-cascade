// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, January 2027. See CHANGES.md.
// The tutorial, asked for by Ahmed Ali. Nothing is asked of YouTube until somebody presses the button, and closing the
// popup takes the player away, so the sound stops with it.
import { el, div, span, btn, icon, link, modal } from "./ui.js";

export const VIDEO = {
  title: "How to use Telegraph Cascade",
  length: "3 min",
  embed: "https://www.youtube-nocookie.com/embed/B_IjtiN6lEY?autoplay=1&rel=0&playsinline=1",
  watch: "https://youtu.be/B_IjtiN6lEY",
};

function play(opener) {
  const frame = el("iframe");
  frame.title = `${VIDEO.title}, video`;
  // The site sends no referrer, and YouTube will not play without one (error 153). Only the player is sent it.
  frame.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
  frame.allowFullscreen = true;
  frame.src = VIDEO.embed;
  modal(VIDEO.title, div("video", frame), el("p", "video-note muted", "Plays from YouTube. ", link(VIDEO.watch, "Open on YouTube")));
  document.getElementById("modal").addEventListener(
    "close",
    () => {
      frame.remove();
      // The button may have been drawn again while the video played, so its replacement will do.
      (opener.isConnected && opener.offsetParent ? opener : document.querySelector(".watch-btn"))?.focus({ preventScroll: true });
    },
    { once: true },
  );
}

/** The button under the home screen's heading. */
export function watchButton() {
  const b = btn("btn outline watch-btn", "Watch how it works", () => play(b), icon("play", 11), span("", "Watch how it works ", el("small", "muted", VIDEO.length)));
  b.setAttribute("aria-haspopup", "dialog");
  return b;
}

/** The same in the phone's "More" menu. The computer's side menu has no room for one more row, so it is not shown
 *  there. `before` closes the menu and says what the keyboard returns to. */
export function watchItem(before) {
  const b = btn("rail-item", "Watch how it works", () => play(before()), span("rail-ico", icon("play", 15)), span("rail-word", "Watch how it works"));
  b.id = "watch-item";
  b.setAttribute("aria-haspopup", "dialog");
  return b;
}
