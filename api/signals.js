// SPDX-License-Identifier: Apache-2.0
// Changed in the community continuation, December 2026. See CHANGES.md.
import { feed, monitor } from "./_lib/signals.js";
import { send } from "./_lib/io.js";
import { updatedCases } from "./_lib/current.js";
import { runCycle } from "./_lib/cycle.js";
import { JOB_MOST, withBudget } from "./_lib/budget.js";
import { withDeadline } from "./_lib/telegraph.js";
import { plainError } from "../public/core.js";
export const config = { maxDuration: 300 };
export default async function handler(req, res) {
  const params = new URL(req.url, "https://cascade.local").searchParams;
  const run = params.has("run");
  if (run && (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`))
    return send(res, { ok: false, error: "Unauthorised" }, 401);
  try {
    // Without storage a serverless run would ask miners and keep nothing.
    if (run && process.env.VERCEL && !process.env.BLOB_READ_WRITE_TOKEN) return send(res, { ok: false, error: "Link private storage before scheduling." }, 503);
    if (run) {
      // One allowance for the whole job: the maps first, then notice checks with what is left. One failing does
      // not stop the other.
      const failed = (e) => ({ error: plainError(e?.message || e) });
      const done = await withBudget(
        JOB_MOST,
        // No request waits for an opening past the point where the job could still save what it has.
        () => withDeadline(270_000, async () => ({ cascades: await runCycle().catch(failed), notices: await monitor().catch(failed) })),
        process.env,
        { upTo: true, job: true },
      );
      // With nothing left, nothing is checked, so that no saved reading is replaced by "unavailable".
      return send(res, done.ran ? { ok: true, ...done.value } : { ok: true, skipped: done.message });
    }
    const offset = Number(params.get("offset") || 0);
    if (!Number.isSafeInteger(offset) || offset < 0)
      return send(res, { ok: false, error: "Invalid offset" }, 400);
    const data = await feed(offset);
    const { regional, ...publicFeed } = data;
    const latest = updatedCases(regional)[0];
    res.setHeader("cache-control", "public, max-age=0, s-maxage=900, stale-while-revalidate=3600");
    send(res, { ok: true, ...publicFeed, regionalCase: latest.regionalUpdate ? latest : null }, 200, { cache: true });
  } catch {
    send(res, { ok: false, error: "Monitor unavailable" }, 503);
  }
}
