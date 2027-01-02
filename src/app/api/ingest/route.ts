import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { claimProject, ingestEvents, pruneMonitoringData } from "@/lib/monitoring";
import {
  LIMITS,
  clampTotal,
  normalizeEvents,
  parsePayload,
  readBodyCapped,
  sourceBucket,
} from "@/lib/monitoring-core";

// Public, cross-origin and cookie-free: the API key is the only credential.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Api-Key",
  "Access-Control-Max-Age": "86400",
};

function reply(body: object, status: number, headers?: Record<string, string>) {
  return NextResponse.json(body, { status, headers: { ...CORS, ...headers } });
}

/** Per-IP limit from wrangler.jsonc. Allows everything outside Cloudflare. */
async function withinIpLimit(request: Request): Promise<boolean> {
  const ip = request.headers.get("cf-connecting-ip");
  if (!ip) return true;
  try {
    const env = getCloudflareContext().env as {
      INGEST_IP_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
    };
    return (await env.INGEST_IP_LIMIT?.limit({ key: ip }))?.success ?? true;
  } catch (err) {
    console.error("Ingest IP limit unavailable", err);
    return true;
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function POST(request: Request) {
  try {
    // Checked first, so floods and unknown keys do not reach the database.
    if (!(await withinIpLimit(request))) {
      return reply({ error: "Rate limit exceeded" }, 429, { "Retry-After": "60" });
    }
    const text = await readBodyCapped(request);
    if (text === null) return reply({ error: "Payload too large" }, 413);

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return reply({ error: "Body must be JSON" }, 400);
    }
    const parsed = parsePayload(json);
    if (!parsed.ok) return reply({ error: parsed.error }, 400);

    const key =
      request.headers.get("x-api-key") ||
      request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ||
      parsed.payload.key;
    const project = key && key.length <= 100 ? await claimProject(key) : null;
    if (!project) return reply({ error: "Invalid API key" }, 401);
    if (project.rateCount > LIMITS.requestsPerMinute) {
      return reply({ error: "Rate limit exceeded" }, 429, { "Retry-After": "60" });
    }

    const events = normalizeEvents(parsed.payload);
    const source = await sourceBucket(request.headers.get("cf-connecting-ip"), project.id);
    await ingestEvents(project, events, clampTotal(parsed.payload), source);

    // First request of a rate window: at most once a minute per project.
    if (project.rateCount === 1) {
      await pruneMonitoringData(project.id).catch((err) =>
        console.error("Monitoring retention failed", err)
      );
    }
    return reply({ accepted: events.length }, 202);
  } catch (err) {
    console.error("Ingest failed", err);
    return reply({ error: "Ingest failed" }, 500);
  }
}
