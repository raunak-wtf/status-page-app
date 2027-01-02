import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { previewStatusPage } from "@/lib/status-import/preview";
import { ImportError } from "@/lib/status-import/types";

const previewSchema = z.object({
  url: z.string().trim().min(1, "Enter a status page URL").max(500),
});

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = previewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid URL" },
      { status: 400 }
    );
  }

  try {
    return NextResponse.json({ preview: await previewStatusPage(parsed.data.url) });
  } catch (err) {
    if (!(err instanceof ImportError)) console.error("Status page preview failed", err);
    return NextResponse.json(
      { error: err instanceof ImportError ? err.message : "Could not read that status page" },
      { status: 400 }
    );
  }
}
