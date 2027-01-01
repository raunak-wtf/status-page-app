import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { authRateLimits } from "@/db/schema";

const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ATTEMPTS = 10;

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "unknown";
}

export async function checkLoginRateLimit(
  key: string
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const db = getDb();
  const now = new Date();

  const [row] = await db
    .select()
    .from(authRateLimits)
    .where(eq(authRateLimits.key, key))
    .limit(1);

  if (!row) return { allowed: true };

  if (row.blockedUntil && row.blockedUntil > now) {
    const retryAfterSeconds = Math.ceil(
      (row.blockedUntil.getTime() - now.getTime()) / 1000
    );
    return { allowed: false, retryAfterSeconds };
  }

  return { allowed: true };
}

export async function recordFailedLogin(key: string): Promise<void> {
  const db = getDb();
  const now = new Date();

  const [row] = await db
    .select()
    .from(authRateLimits)
    .where(eq(authRateLimits.key, key))
    .limit(1);

  if (!row || now.getTime() - row.windowStart.getTime() > WINDOW_MS) {
    await db
      .insert(authRateLimits)
      .values({
        key,
        attempts: 1,
        windowStart: now,
        blockedUntil: null,
      })
      .onConflictDoUpdate({
        target: authRateLimits.key,
        set: {
          attempts: 1,
          windowStart: now,
          blockedUntil: null,
        },
      });
    return;
  }

  const nextAttempts = row.attempts + 1;
  const blockedUntil =
    nextAttempts >= MAX_ATTEMPTS ? new Date(now.getTime() + WINDOW_MS) : null;

  await db
    .update(authRateLimits)
    .set({ attempts: nextAttempts, blockedUntil })
    .where(eq(authRateLimits.key, key));
}

export async function clearLoginRateLimit(key: string): Promise<void> {
  const db = getDb();
  await db.delete(authRateLimits).where(eq(authRateLimits.key, key));
}
