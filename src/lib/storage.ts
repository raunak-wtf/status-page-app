import { AwsClient } from "aws4fetch";
import { generateId } from "./utils";

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/gif",
]);

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5MB

export function isStorageConfigured(): boolean {
  return Boolean(
    process.env.S3_ENDPOINT &&
      process.env.S3_BUCKET &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY &&
      process.env.S3_PUBLIC_URL
  );
}

function extensionForMime(mime: string): string {
  switch (mime) {
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/svg+xml":
      return "svg";
    case "image/gif":
      return "gif";
    case "image/x-icon":
    case "image/vnd.microsoft.icon":
      return "ico";
    default:
      return "bin";
  }
}

export async function uploadAssetToStorage(
  file: File,
  folder: "logos" | "favicons" | "attachments" = "logos"
): Promise<{ url: string; key: string }> {
  if (!isStorageConfigured()) {
    throw new Error(
      "Object storage is not configured. Set S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, and S3_PUBLIC_URL in .env"
    );
  }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error(
      `Unsupported file type: ${file.type || "unknown"}. Allowed: PNG, JPEG, WEBP, SVG, GIF, ICO.`
    );
  }

  if (file.size > MAX_FILE_BYTES) {
    throw new Error("File exceeds the 5 MB limit.");
  }

  const endpoint = process.env.S3_ENDPOINT!.replace(/\/+$/, "");
  const bucket = process.env.S3_BUCKET!;
  const publicBase = process.env.S3_PUBLIC_URL!.replace(/\/+$/, "");
  const region = process.env.S3_REGION || "auto";

  const ext = extensionForMime(file.type);
  const key = `${folder}/${generateId("asset")}.${ext}`;
  const uploadUrl = `${endpoint}/${bucket}/${key}`;

  const aws = new AwsClient({
    accessKeyId: process.env.S3_ACCESS_KEY_ID!,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!,
    region,
    service: "s3",
  });

  const arrayBuffer = await file.arrayBuffer();
  const res = await aws.fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": file.type,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
    body: arrayBuffer,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Storage upload failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  return {
    key,
    url: `${publicBase}/${key}`,
  };
}
