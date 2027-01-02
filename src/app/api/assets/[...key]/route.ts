import { NextResponse } from "next/server";
import { fetchAssetFromStorage } from "@/lib/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string[] }> }
) {
  const { key } = await context.params;
  const joinedKey = key.join("/");

  const upstream = await fetchAssetFromStorage(joinedKey);
  if (!upstream) {
    return new NextResponse("Not found", { status: 404 });
  }

  const contentType =
    upstream.headers.get("content-type") || "application/octet-stream";

  return new NextResponse(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      // Imported SVGs come from third parties: never let one run script on our origin.
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
