import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { pageIntegrations, type PageIntegration } from "@/db/schema";
import {
  sendIntegrationMessage,
  sendIntegrationText,
  type IntegrationConfig,
  type IntegrationMessage,
  type SendResult,
} from "./integrations";
import { decryptSecret } from "./secret-box";

/** Sends one message or test text and records the outcome on the row. */
export async function deliverToIntegration(
  row: PageIntegration,
  content: IntegrationMessage | string
): Promise<SendResult> {
  let result: SendResult;
  try {
    const config = JSON.parse(
      await decryptSecret(row.config)
    ) as IntegrationConfig;
    result =
      typeof content === "string"
        ? await sendIntegrationText(config, content)
        : await sendIntegrationMessage(config, content);
  } catch {
    result = {
      ok: false,
      error:
        "Saved credentials could not be decrypted. Disconnect and save them again.",
    };
  }

  await getDb()
    .update(pageIntegrations)
    .set(
      result.ok
        ? { lastError: null, lastSentAt: new Date() }
        : { lastError: result.error }
    )
    .where(eq(pageIntegrations.id, row.id));

  return result;
}

/**
 * Posts an update to every enabled integration of a page. Never throws, so
 * incident publishing and subscriber delivery are unaffected by failures.
 */
export async function postToIntegrations(
  statusPageId: string,
  message: IntegrationMessage
): Promise<void> {
  try {
    const rows = await getDb()
      .select()
      .from(pageIntegrations)
      .where(
        and(
          eq(pageIntegrations.statusPageId, statusPageId),
          eq(pageIntegrations.enabled, true)
        )
      );
    await Promise.allSettled(
      rows.map((row) => deliverToIntegration(row, message))
    );
  } catch (error) {
    console.error(
      "Integration delivery failed:",
      error instanceof Error ? error.name : "unknown error"
    );
  }
}
