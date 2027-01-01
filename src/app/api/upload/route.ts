import { NextResponse } from "next/server";
import { getCurrentUser, isSameOriginRequest } from "@/lib/auth";
import { uploadAssetToStorage } from "@/lib/storage";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const folderRaw = String(formData.get("folder") || "logos");
    const folder =
      folderRaw === "favicons" || folderRaw === "attachments"
        ? folderRaw
        : "logos";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing file field" }, { status: 400 });
    }

    const uploaded = await uploadAssetToStorage(file, folder);
    return NextResponse.json(uploaded, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 400 }
    );
  }
}
