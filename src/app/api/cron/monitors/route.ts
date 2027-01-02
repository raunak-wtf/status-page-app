import { NextResponse } from "next/server";
import { pruneMonitoringData } from "@/lib/monitoring";
import { runAllActiveMonitors } from "@/lib/monitors";

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const authHeader = request.headers.get("authorization");
  if (authHeader === `Bearer ${secret}`) return true;

  const url = new URL(request.url);
  if (url.searchParams.get("secret") === secret) return true;

  return false;
}

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const results = await runAllActiveMonitors();
  // Retention for projects that have stopped sending. Never fails the cron run.
  await pruneMonitoringData().catch((err) =>
    console.error("Monitoring retention failed", err)
  );
  return NextResponse.json({
    ok: true,
    checked: results.length,
    results,
    timestamp: new Date().toISOString(),
  });
}

export async function POST(request: Request) {
  return GET(request);
}
