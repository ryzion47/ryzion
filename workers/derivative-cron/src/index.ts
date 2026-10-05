/**
 * Derivative cron Worker — the free background thumbnail pipeline.
 *
 * On a schedule (see wrangler.toml `crons`), this POSTs to the app's existing
 * /api/public/process-derivatives endpoint, which renders a small batch of image derivatives
 * (thumb/webp/avif) with Sharp on Vercel and marks the jobs done. Running it here, on a Cloudflare
 * Cron Trigger (free), means:
 *   - generation happens off the web request path (uploads return instantly, no 524s),
 *   - rendering stays on Vercel/Sharp (no per-image Cloudflare transformation cost),
 *   - no paid Queues and no open browser tab required.
 *
 * Each call uses a small DRAIN_LIMIT so it finishes under Cloudflare's ~100s edge limit. The app
 * endpoint uses FOR UPDATE SKIP LOCKED, so overlapping runs divide the queue rather than collide.
 */

export interface Env {
  /** The app's drain endpoint, e.g. https://studio.ryzionos.com/api/public/process-derivatives */
  DRAIN_URL: string;
  /** Matches the app's DERIVATIVES_WORKER_SECRET (or CRON_SECRET) for this environment. */
  DRAIN_SECRET: string;
  /** Jobs per call; keep small so each call stays under the 100s edge limit. */
  DRAIN_LIMIT?: string;
  /** Sequential drain calls per tick. */
  DRAIN_ROUNDS?: string;
}

async function drain(env: Env): Promise<{ rounds: number; lastClaimed: number }> {
  if (!env.DRAIN_URL || !env.DRAIN_SECRET) {
    throw new Error("DRAIN_URL and DRAIN_SECRET must be configured");
  }
  const limit = Math.max(1, Math.min(12, Number(env.DRAIN_LIMIT ?? "6") || 6));
  const maxRounds = Math.max(1, Number(env.DRAIN_ROUNDS ?? "1") || 1);
  const url = `${env.DRAIN_URL.replace(/\?.*$/, "")}?limit=${limit}`;

  let rounds = 0;
  let lastClaimed = 0;
  for (let i = 0; i < maxRounds; i++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${env.DRAIN_SECRET}` },
    });
    rounds++;
    if (!res.ok) break;
    const data = (await res.json().catch(() => ({}))) as { claimed?: number };
    lastClaimed = data.claimed ?? 0;
    if (!lastClaimed) break; // queue drained
  }
  return { rounds, lastClaimed };
}

export default {
  // Scheduled by the cron trigger. waitUntil keeps the drain alive after the handler returns.
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      drain(env).catch((err) => {
        console.error("[derivative-cron] drain failed:", err);
      }),
    );
  },

  // Manual trigger / health check — same shared secret as the drain endpoint.
  async fetch(request: Request, env: Env): Promise<Response> {
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json", "cache-control": "no-store" },
      });
    if (request.headers.get("authorization") !== `Bearer ${env.DRAIN_SECRET}`) {
      return json({ error: "Unauthorized" }, 401);
    }
    try {
      const result = await drain(env);
      return json({ ok: true, ...result });
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 500);
    }
  },
};
