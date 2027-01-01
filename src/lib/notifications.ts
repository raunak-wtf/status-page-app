import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { subscribers } from "@/db/schema";
import { sendIncidentNotificationEmail } from "./email";
import { getAppUrl } from "./utils";

export async function dispatchIncidentNotifications(params: {
  statusPageId: string;
  pageName: string;
  pageSlug: string;
  incidentId: string;
  incidentTitle: string;
  incidentType: string;
  status: string;
  message: string;
  affectedComponentIds: string[];
  affectedComponentNames: string[];
}): Promise<{ emailsSent: number; webhooksSent: number }> {
  const db = getDb();
  const activeSubscribers = await db
    .select()
    .from(subscribers)
    .where(
      and(
        eq(subscribers.statusPageId, params.statusPageId),
        eq(subscribers.verified, true)
      )
    );

  const matching = activeSubscribers.filter((sub) => {
    if (sub.allComponents) return true;
    if (params.affectedComponentIds.length === 0) return true;
    return params.affectedComponentIds.some((cid) =>
      sub.componentIds.includes(cid)
    );
  });

  let emailsSent = 0;
  let webhooksSent = 0;

  await Promise.allSettled(
    matching.map(async (sub) => {
      if (sub.channel === "email") {
        const sent = await sendIncidentNotificationEmail({
          to: sub.endpoint,
          pageName: params.pageName,
          pageSlug: params.pageSlug,
          incidentId: params.incidentId,
          incidentTitle: params.incidentTitle,
          incidentType: params.incidentType,
          status: params.status,
          message: params.message,
          componentNames: params.affectedComponentNames,
          unsubscribeToken: sub.unsubscribeToken,
        });
        if (sent) emailsSent++;
      } else if (sub.channel === "webhook") {
        const res = await fetch(sub.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event: "incident.updated",
            page: {
              id: params.statusPageId,
              name: params.pageName,
              slug: params.pageSlug,
              url: `${getAppUrl()}/s/${params.pageSlug}`,
            },
            incident: {
              id: params.incidentId,
              title: params.incidentTitle,
              type: params.incidentType,
              status: params.status,
              message: params.message,
              components: params.affectedComponentNames,
              url: `${getAppUrl()}/s/${params.pageSlug}/incidents/${params.incidentId}`,
            },
            timestamp: new Date().toISOString(),
          }),
        });
        if (res.ok) webhooksSent++;
      }
    })
  );

  return { emailsSent, webhooksSent };
}
