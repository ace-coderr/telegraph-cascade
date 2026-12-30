// SPDX-License-Identifier: Apache-2.0
// Added in the community continuation, December 2026. See CHANGES.md.
// The page's built-in examples keep what they found, so that pressing one still shows something when a new run cannot
// be had. One file for each example. A saved result under a day old is shown as it is and nothing is asked. An older
// one is run again, once a day at most, and is shown with its date when that run is refused or does not work, for up
// to a week. Nothing from a visitor's own words or choices comes here.
import { put } from "@vercel/blob";
import { readState, updateShared } from "./blob.js";

export const FRESH = 24 * 3_600_000;
export const LAST = 7 * FRESH;
// A run not heard from for this long is not going to finish.
const HELD = 90_000;

const memory = new Map();
const pending = new Map();
export const forgetExamples = () => {
  memory.clear();
  pending.clear();
};
/** For tests: what is saved stays, and this server forgets what it has under way, as if it were another one. */
export const forgetUnderWay = () => pending.clear();

async function read(name, env) {
  try {
    return (env.BLOB_READ_WRITE_TOKEN ? await readState(name) : memory.get(name)) || null;
  } catch {
    return null;
  }
}
/** Changes the file only over the version that was read, so two servers cannot both start a run.
 *  Returns null once saved, what `edit` refused with, or undefined when it could not be saved. */
async function change(name, env, edit) {
  if (env.BLOB_READ_WRITE_TOKEN) return updateShared(name, edit, () => ({}), 4);
  const state = { ...memory.get(name) };
  const refused = edit(state);
  if (refused) return refused;
  memory.set(name, state);
  return null;
}
async function write(name, env, value) {
  if (!env.BLOB_READ_WRITE_TOKEN) return void memory.set(name, value);
  await put(name, JSON.stringify(value), { access: "private", contentType: "application/json", allowOverwrite: true, abortSignal: AbortSignal.timeout(8000) });
}

const when = (s) => Date.parse(s || "") || 0;
const running = (s, now) => !!s?.tried && !s.failed && when(s.tried) > when(s.at) && now - when(s.tried) < HELD;

/**
 * What to show for one built-in example.
 *   open(stored) → the saved result, or null        seal(result, now) → what is stored for it
 *   blocked()    → why no run can be had just now, looked at without changing anything, or null
 *   run()        → { refused } or { value, ok }     worse(value, saved) → the new run found less than the saved one
 * Returns { result, at, why } to show (`why` is "limit" or "failed" when it is an older one than was wanted),
 * { refused } when there is nothing saved and no run can be had, or { value } when a run did not work and there is
 * nothing to fall back on.
 */
export async function keptExample(o) {
  const { name, now = Date.now } = o;
  let found = await look(o);
  if (found.fresh) return old(found, null);
  if (!pending.has(name)) {
    if (running(found.stored, now())) return fromElsewhere(o, found);
    // One new run a day. With nothing saved, a run that failed leaves the next press free to try.
    if (found.result && now() - when(found.stored.tried) < FRESH && when(found.stored.tried) > when(found.stored.at)) return old(found, "failed");
    const no = await o.blocked?.();
    if (no) return found.result ? old(found, "limit") : { refused: no };
  }
  if (!pending.has(name)) pending.set(name, attempt(o, found).finally(() => pending.delete(name)));
  return pending.get(name);
}

/** What is saved for this example, if it is still young enough to show. */
async function look({ name, env, open, now = Date.now }) {
  const stored = await read(name, env);
  const age = now() - when(stored?.at);
  const result = stored?.at && age < LAST ? open(stored) : null;
  return { stored, result, fresh: !!result && age < FRESH };
}
const old = (found, why) => ({ result: found.result, at: found.stored.at, why });

/** Another server is running it: its answer is waited for, not paid for a second time. */
async function fromElsewhere(o, found) {
  const { now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = o;
  for (let i = 0; i < 20 && running(found.stored, now()); i++) {
    await wait(1500);
    found = await look(o);
  }
  if (found.fresh) return old(found, null);
  return found.result ? old(found, "failed") : { value: null };
}

async function attempt(o, found) {
  const { name, env, now = Date.now } = o;
  const started = new Date(now()).toISOString();
  const before = { tried: found.stored?.tried, failed: found.stored?.failed };
  const claimed = await change(name, env, (s) => {
    if (running(s, now()) || (s.tried && s.tried !== before.tried)) return "held";
    s.tried = started;
    delete s.failed;
    return null;
  });
  if (claimed === "held") return fromElsewhere(o, await look(o));
  /** Gives the claim back: nothing was run, or there is nothing saved that a failed run would spare. */
  const release = () =>
    change(name, env, (s) => {
      if (before.tried) s.tried = before.tried;
      else delete s.tried;
      if (before.failed) s.failed = before.failed;
      return null;
    });
  let ran;
  try {
    ran = await o.run();
  } catch (e) {
    if (!found.result) {
      await release();
      throw e;
    }
    ran = { ok: false };
  }
  if (ran.refused) {
    await release();
    return found.result ? old(found, "limit") : { refused: ran.refused };
  }
  if (ran.ok && !(found.result && o.worse?.(ran.value, found.result))) {
    const at = new Date(now()).toISOString();
    try {
      await write(name, env, { at, tried: at, ...o.seal(ran.value, now()) });
    } catch {}
    return { result: ran.value, at, why: null, isNew: true };
  }
  if (!found.result) {
    await release();
    return { value: ran.value };
  }
  await change(name, env, (s) => ((s.failed = true), null));
  return old(found, "failed");
}
