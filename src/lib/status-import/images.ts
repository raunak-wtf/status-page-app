import { safeFetch, type FetchImpl } from "./safe-fetch.ts";
import { ImportError } from "./types.ts";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const EXTENSIONS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/x-icon": "ico",
  "image/svg+xml": "svg",
} as const;

/** The image type according to the bytes, or null when they are not a supported image. */
export function sniffImageType(bytes: Uint8Array): keyof typeof EXTENSIONS | null {
  const starts = (signature: number[], offset = 0) =>
    signature.every((byte, i) => bytes[offset + i] === byte);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (starts([0, 0, 1, 0])) return "image/x-icon";

  const head = new TextDecoder()
    .decode(bytes.subarray(0, 4096))
    .replace(/^\uFEFF/, "")
    .replace(/<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/gi, "")
    .trimStart();
  return /^<svg[\s>/]/i.test(head) ? "image/svg+xml" : null;
}

export async function downloadImage(url: string, fetchImpl?: FetchImpl): Promise<File> {
  const res = await safeFetch(url, { maxBytes: MAX_IMAGE_BYTES, fetchImpl });
  const type = sniffImageType(res.bytes);
  if (res.status !== 200 || res.contentType.startsWith("text/html") || !type) {
    throw new ImportError("It is not a supported image.");
  }
  return new File([res.bytes], `import.${EXTENSIONS[type]}`, { type });
}
