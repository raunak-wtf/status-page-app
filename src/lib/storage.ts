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

function getStorageConfig() {
  const endpoint = (
    process.env.S3_ENDPOINT ||
    process.env.R2_JURISDICTION_ENDPOINT ||
    ""
  ).replace(/\/+$/, "");
  const bucket = process.env.S3_BUCKET || process.env.R2_BUCKET_NAME || "";
  const accessKeyId =
    process.env.S3_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID || "";
  const secretAccessKey =
    process.env.S3_SECRET_ACCESS_KEY || process.env.R2_SECRET_ACCESS_KEY || "";
  const region = process.env.S3_REGION || "auto";
  const publicUrl = (process.env.S3_PUBLIC_URL || "").replace(/\/+$/, "");

  return { endpoint, bucket, accessKeyId, secretAccessKey, region, publicUrl };
}

export function isStorageConfigured(): boolean {
  const cfg = getStorageConfig();
  return Boolean(
    cfg.endpoint && cfg.bucket && cfg.accessKeyId && cfg.secretAccessKey
  );
}

function createS3Client() {
  const cfg = getStorageConfig();
  if (!cfg.endpoint || !cfg.bucket || !cfg.accessKeyId || !cfg.secretAccessKey) {
    throw new Error(
      "Object storage is not configured. Set S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY in .env"
    );
  }
  return {
    cfg,
    aws: new AwsClient({
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      region: cfg.region,
      service: "s3",
    }),
  };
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
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error(
      `Unsupported file type: ${file.type || "unknown"}. Allowed: PNG, JPEG, WEBP, SVG, GIF, ICO.`
    );
  }

  if (file.size > MAX_FILE_BYTES) {
    throw new Error("File exceeds the 5 MB limit.");
  }

  const { cfg, aws } = createS3Client();
  const ext = extensionForMime(file.type);
  const key = `${folder}/${generateId("asset")}.${ext}`;
  const uploadUrl = `${cfg.endpoint}/${cfg.bucket}/${key}`;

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
    throw new Error(
      `Storage upload failed (${res.status}): ${errText.slice(0, 200)}`
    );
  }

  const url = cfg.publicUrl ? `${cfg.publicUrl}/${key}` : `/api/assets/${key}`;
  return { key, url };
}

export async function fetchAssetFromStorage(
  key: string
): Promise<Response | null> {
  if (!isStorageConfigured()) return null;
  const cleanKey = key.replace(/^\/+/, "");
  if (
    cleanKey.includes("..") ||
    !/^(logos|favicons|attachments)\/[a-zA-Z0-9._-]+$/.test(cleanKey)
  ) {
    return null;
  }

  const { cfg, aws } = createS3Client();
  const objectUrl = `${cfg.endpoint}/${cfg.bucket}/${cleanKey}`;
  const res = await aws.fetch(objectUrl, { method: "GET" });
  if (!res.ok) return null;
  return res;
}
