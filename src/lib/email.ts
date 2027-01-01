import { Resend } from "resend";
import { getAppUrl } from "./utils";

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  return new Resend(apiKey);
}

function getFromEmail(): string {
  return process.env.RESEND_FROM_EMAIL || "Status Updates <onboarding@resend.dev>";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function sendVerificationEmail(params: {
  to: string;
  pageName: string;
  pageSlug: string;
  verificationToken: string;
}): Promise<boolean> {
  const resend = getResendClient();
  if (!resend) return false;

  const verifyUrl = `${getAppUrl()}/api/public/${params.pageSlug}/subscribe?verify=${encodeURIComponent(
    params.verificationToken
  )}`;

  await resend.emails.send({
    from: getFromEmail(),
    to: params.to,
    subject: `Confirm your subscription to ${params.pageName}`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #18181b;">
        <h2 style="margin: 0 0 12px; font-size: 20px;">Confirm your subscription</h2>
        <p style="margin: 0 0 20px; color: #52525b; line-height: 1.5;">
          You requested email notifications for incident and maintenance updates from <strong>${escapeHtml(
            params.pageName
          )}</strong>.
        </p>
        <a href="${verifyUrl}" style="display: inline-block; background: #10b981; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600;">
          Confirm Subscription
        </a>
        <p style="margin: 24px 0 0; font-size: 12px; color: #71717a;">
          If you did not request this, you can safely ignore this email.
        </p>
      </div>
    `,
  });

  return true;
}

export async function sendIncidentNotificationEmail(params: {
  to: string;
  pageName: string;
  pageSlug: string;
  incidentId: string;
  incidentTitle: string;
  incidentType: string;
  status: string;
  message: string;
  componentNames: string[];
  unsubscribeToken: string;
}): Promise<boolean> {
  const resend = getResendClient();
  if (!resend) return false;

  const incidentUrl = `${getAppUrl()}/s/${params.pageSlug}/incidents/${params.incidentId}`;
  const unsubscribeUrl = `${getAppUrl()}/api/public/${params.pageSlug}/subscribe?unsubscribe=${encodeURIComponent(
    params.unsubscribeToken
  )}`;
  const typeLabel =
    params.incidentType === "maintenance"
      ? "Scheduled Maintenance"
      : params.incidentType === "notice"
      ? "Notice"
      : "Incident Update";

  await resend.emails.send({
    from: getFromEmail(),
    to: params.to,
    subject: `[${params.pageName}] ${params.incidentTitle} (${params.status.replace(/_/g, " ")})`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; color: #18181b;">
        <div style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: #10b981; margin-bottom: 6px;">
          ${escapeHtml(params.pageName)} &middot; ${escapeHtml(typeLabel)}
        </div>
        <h2 style="margin: 0 0 8px; font-size: 20px;">${escapeHtml(params.incidentTitle)}</h2>
        <div style="display: inline-block; padding: 3px 10px; border-radius: 999px; background: #f4f4f5; color: #27272a; font-size: 12px; font-weight: 600; margin-bottom: 16px;">
          Status: ${escapeHtml(params.status.replace(/_/g, " "))}
        </div>
        <p style="margin: 0 0 16px; color: #3f3f46; line-height: 1.6; white-space: pre-wrap;">${escapeHtml(
          params.message
        )}</p>
        ${
          params.componentNames.length > 0
            ? `<p style="margin: 0 0 20px; font-size: 13px; color: #52525b;"><strong>Affected components:</strong> ${escapeHtml(
                params.componentNames.join(", ")
              )}</p>`
            : ""
        }
        <a href="${incidentUrl}" style="display: inline-block; background: #18181b; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 14px;">
          View Incident Details
        </a>
        <hr style="border: none; border-top: 1px solid #e4e4e7; margin: 24px 0 16px;" />
        <p style="margin: 0; font-size: 12px; color: #71717a;">
          You are receiving this because you subscribed to ${escapeHtml(params.pageName)}.
          <a href="${unsubscribeUrl}" style="color: #52525b;">Unsubscribe</a>
        </p>
      </div>
    `,
  });

  return true;
}

export async function sendProblemReportEmail(params: {
  to: string;
  pageName: string;
  reporterEmail: string;
  componentName?: string;
  summary: string;
  details: string;
}): Promise<boolean> {
  const resend = getResendClient();
  if (!resend) return false;

  await resend.emails.send({
    from: getFromEmail(),
    to: params.to,
    subject: `[${params.pageName}] Problem report: ${params.summary}`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #18181b;">
        <h2 style="margin: 0 0 12px; font-size: 18px;">New problem report on ${escapeHtml(
          params.pageName
        )}</h2>
        <p style="margin: 0 0 8px;"><strong>From:</strong> ${escapeHtml(
          params.reporterEmail || "Anonymous"
        )}</p>
        ${
          params.componentName
            ? `<p style="margin: 0 0 8px;"><strong>Component:</strong> ${escapeHtml(
                params.componentName
              )}</p>`
            : ""
        }
        <p style="margin: 0 0 8px;"><strong>Summary:</strong> ${escapeHtml(params.summary)}</p>
        <p style="margin: 12px 0 0; white-space: pre-wrap; color: #3f3f46;">${escapeHtml(
          params.details
        )}</p>
      </div>
    `,
  });

  return true;
}
