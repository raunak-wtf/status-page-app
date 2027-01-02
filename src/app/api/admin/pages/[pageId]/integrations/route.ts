import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  pageIntegrations,
  statusPages,
  type PageIntegration,
} from "@/db/schema";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { deliverToIntegration } from "@/lib/integration-delivery";
import {
  integrationHint,
  isValidSlackWebhookUrl,
  isValidTelegramChatId,
  isValidTelegramToken,
  type IntegrationConfig,
} from "@/lib/integrations";
import { encryptSecret } from "@/lib/secret-box";
import { generateId } from "@/lib/utils";

type RouteContext = { params: Promise<{ pageId: string }> };

const providerSchema = z.enum(["telegram", "slack"]);

const saveSchema = z.object({
  provider: providerSchema,
  enabled: z.boolean().optional(),
  botToken: z
    .string()
    .trim()
    .refine(isValidTelegramToken, "Enter a valid Telegram bot token")
    .optional(),
  chatId: z
    .string()
    .trim()
    .refine(isValidTelegramChatId, "Enter a numeric chat ID or @channelname")
    .optional(),
  webhookUrl: z
    .string()
    .trim()
    .max(300)
    .refine(
      isValidSlackWebhookUrl,
      "Webhook URL must start with https://hooks.slack.com/services/"
    )
    .optional(),
});

/** Never includes the stored config. */
function toView(row: PageIntegration) {
  return {
    provider: row.provider,
    hint: row.hint,
    enabled: row.enabled,
    lastError: row.lastError,
    lastSentAt: row.lastSentAt,
  };
}

async function guard(request: Request, mutating: boolean) {
  if (mutating && !isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

async function findIntegration(pageId: string, provider: string) {
  const [row] = await getDb()
    .select()
    .from(pageIntegrations)
    .where(
      and(
        eq(pageIntegrations.statusPageId, pageId),
        eq(pageIntegrations.provider, provider)
      )
    )
    .limit(1);
  return row;
}

export async function GET(request: Request, context: RouteContext) {
  const denied = await guard(request, false);
  if (denied) return denied;

  const { pageId } = await context.params;
  const rows = await getDb()
    .select()
    .from(pageIntegrations)
    .where(eq(pageIntegrations.statusPageId, pageId));

  return NextResponse.json({ integrations: rows.map(toView) });
}

export async function PUT(request: Request, context: RouteContext) {
  const denied = await guard(request, true);
  if (denied) return denied;

  const { pageId } = await context.params;
  const parsed = saveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid integration" },
      { status: 400 }
    );
  }

  const { provider, enabled, botToken, chatId, webhookUrl } = parsed.data;
  let config: IntegrationConfig | null = null;
  if (provider === "telegram" && (botToken || chatId)) {
    if (!botToken || !chatId) {
      return NextResponse.json(
        { error: "Bot token and chat ID are both required" },
        { status: 400 }
      );
    }
    config = { provider, botToken, chatId };
  } else if (provider === "slack" && webhookUrl) {
    config = { provider, webhookUrl };
  }

  const db = getDb();
  const [page] = await db
    .select({ id: statusPages.id })
    .from(statusPages)
    .where(eq(statusPages.id, pageId))
    .limit(1);
  if (!page) {
    return NextResponse.json({ error: "Status page not found" }, { status: 404 });
  }

  if (!config) {
    if (enabled === undefined) {
      return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
    }
    const [updated] = await db
      .update(pageIntegrations)
      .set({ enabled, updatedAt: new Date() })
      .where(
        and(
          eq(pageIntegrations.statusPageId, pageId),
          eq(pageIntegrations.provider, provider)
        )
      )
      .returning();
    if (!updated) {
      return NextResponse.json(
        { error: "Integration is not connected" },
        { status: 404 }
      );
    }
    return NextResponse.json({ integration: toView(updated) });
  }

  const values = {
    config: await encryptSecret(JSON.stringify(config)),
    hint: integrationHint(config),
    enabled: enabled ?? true,
    lastError: null,
    lastSentAt: null,
    updatedAt: new Date(),
  };
  const [saved] = await db
    .insert(pageIntegrations)
    .values({
      id: generateId("int"),
      statusPageId: pageId,
      provider,
      ...values,
    })
    .onConflictDoUpdate({
      target: [pageIntegrations.statusPageId, pageIntegrations.provider],
      set: values,
    })
    .returning();

  return NextResponse.json({ integration: toView(saved) });
}

/** Sends a test message. */
export async function POST(request: Request, context: RouteContext) {
  const denied = await guard(request, true);
  if (denied) return denied;

  const { pageId } = await context.params;
  const parsed = z
    .object({ provider: providerSchema })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid provider" }, { status: 400 });
  }

  const row = await findIntegration(pageId, parsed.data.provider);
  if (!row) {
    return NextResponse.json(
      { error: "Integration is not connected" },
      { status: 404 }
    );
  }

  const result = await deliverToIntegration(
    row,
    "Test message from your status page. This integration is connected."
  );
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request, context: RouteContext) {
  const denied = await guard(request, true);
  if (denied) return denied;

  const { pageId } = await context.params;
  const provider = providerSchema.safeParse(
    new URL(request.url).searchParams.get("provider")
  );
  if (!provider.success) {
    return NextResponse.json({ error: "Invalid provider" }, { status: 400 });
  }

  await getDb()
    .delete(pageIntegrations)
    .where(
      and(
        eq(pageIntegrations.statusPageId, pageId),
        eq(pageIntegrations.provider, provider.data)
      )
    );

  return NextResponse.json({ ok: true });
}
