import { NextResponse, type NextRequest } from "next/server";

const RESERVED_PREFIXES = [
  "/api",
  "/admin",
  "/login",
  "/setup",
  "/s/",
  "/_next",
  "/favicon.ico",
  "/sp-monitor.js",
];

function getPrimaryHost(): string | null {
  try {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!appUrl) return null;
    return new URL(appUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (RESERVED_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const hostHeader = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(":")[0]
    .toLowerCase()
    .trim();

  if (
    !hostHeader ||
    hostHeader === "localhost" ||
    hostHeader === "127.0.0.1" ||
    hostHeader.endsWith(".workers.dev") ||
    hostHeader.endsWith(".pages.dev")
  ) {
    return NextResponse.next();
  }

  const primaryHost = getPrimaryHost();
  if (primaryHost && hostHeader === primaryHost) {
    return NextResponse.next();
  }

  try {
    const resolveUrl = new URL(
      `/api/public/resolve-domain?host=${encodeURIComponent(hostHeader)}`,
      request.url
    );
    const res = await fetch(resolveUrl.toString(), {
      headers: { "x-internal-resolve": "1" },
    });
    if (!res.ok) return NextResponse.next();
    const data = (await res.json()) as { slug?: string | null };
    if (!data.slug) return NextResponse.next();

    const rewritten = request.nextUrl.clone();
    rewritten.pathname =
      pathname === "/" ? `/s/${data.slug}` : `/s/${data.slug}${pathname}`;
    return NextResponse.rewrite(rewritten);
  } catch {
    return NextResponse.next();
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
