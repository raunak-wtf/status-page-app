import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { components, statusPages, users } from "@/db/schema";
import {
  createSession,
  hasAnyAdmin,
  hashPassword,
  isSameOriginRequest,
} from "@/lib/auth";
import { generateId } from "@/lib/utils";

const setupSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email address").max(160),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters for admin security")
    .max(128),
  initialPageName: z.string().trim().max(80).optional(),
});

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  try {
    const alreadyInitialized = await hasAnyAdmin();
    if (alreadyInitialized) {
      return NextResponse.json(
        {
          error:
            "Admin account already exists. Public sign-up is permanently disabled.",
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = setupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 }
      );
    }

    const { name, email, password, initialPageName } = parsed.data;
    const db = getDb();
    const userId = generateId("usr");
    const passwordHash = await hashPassword(password);

    await db.insert(users).values({
      id: userId,
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: "admin",
    });

    // Create a starter default status page so the admin lands in a ready-to-use workspace
    const pageName = initialPageName?.trim() || "System Status";
    const pageId = generateId("sp");
    await db.insert(statusPages).values({
      id: pageId,
      slug: "status",
      name: pageName,
      description: "Live operational status and incident updates.",
      isDefault: true,
      isPublished: true,
      theme: "dark",
    });

    const starterComponents = ["Website", "API", "Dashboard"];
    await db.insert(components).values(
      starterComponents.map((compName, idx) => ({
        id: generateId("cmp"),
        statusPageId: pageId,
        name: compName,
        description: `${compName} availability and response health`,
        status: "operational",
        sortOrder: idx,
      }))
    );

    await createSession(userId, {
      ipAddress: request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent"),
    });

    return NextResponse.json(
      {
        user: { id: userId, name, email: email.toLowerCase(), role: "admin" },
        defaultPageId: pageId,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to complete admin setup",
      },
      { status: 500 }
    );
  }
}
