import { NextResponse } from "next/server";
import { getCurrentUser, hasAnyAdmin } from "@/lib/auth";

export async function GET() {
  try {
    const [initialized, user] = await Promise.all([
      hasAnyAdmin(),
      getCurrentUser(),
    ]);
    return NextResponse.json({
      initialized,
      user: user
        ? { id: user.id, email: user.email, name: user.name, role: user.role }
        : null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Database connection failed. Check DATABASE_URL.",
      },
      { status: 500 }
    );
  }
}
