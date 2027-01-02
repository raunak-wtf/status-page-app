import { ImportError } from "./types.ts";

export class BlockedUrlError extends ImportError {}

export type FetchImpl = (url: string, init: RequestInit) => Promise<Response>;

const MAX_REDIRECTS = 5;

function isPrivateIPv4(host: string): boolean {
  const [a, b, c] = host.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

// Only global unicast (2000::/3) is allowed, which already excludes loopback,
// link-local, unique-local, IPv4-mapped and NAT64 addresses.
function isPrivateIPv6(address: string): boolean {
  const [first, second] = address.split(":").map((part) => parseInt(part || "0", 16));
  if (!(first >= 0x2000 && first <= 0x3fff)) return true;
  // Teredo, documentation and 6to4 ranges can carry a private IPv4 address.
  return first === 0x2002 || (first === 0x2001 && (second === 0 || second === 0xdb8));
}

/** Parses a URL and rejects anything that is not a plain public http(s) URL. */
export function assertPublicUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new BlockedUrlError("Enter a valid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BlockedUrlError("Only http and https URLs are allowed.");
  }
  if (url.username || url.password) {
    throw new BlockedUrlError("URLs with credentials are not allowed.");
  }
  if (url.port) {
    throw new BlockedUrlError("Custom ports are not allowed.");
  }

  // The URL parser has already normalized decimal, hex and short IPv4 forms.
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  const blocked = host.startsWith("[")
    ? isPrivateIPv6(host.slice(1, -1))
    : /^\d+\.\d+\.\d+\.\d+$/.test(host)
      ? isPrivateIPv4(host)
      : !host.includes(".") || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host);
  if (blocked) {
    throw new BlockedUrlError("Private or local addresses are not allowed.");
  }
  return url;
}

export function isPublicUrl(input: string): boolean {
  try {
    assertPublicUrl(input);
    return true;
  } catch {
    return false;
  }
}

export interface FetchResult {
  url: URL;
  status: number;
  contentType: string;
  bytes: Uint8Array<ArrayBuffer>;
}

async function readCapped(res: Response, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const tooLarge = () => new ImportError("The response is too large to import.");
  if (Number(res.headers.get("content-length")) > maxBytes) {
    await res.body?.cancel();
    throw tooLarge();
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** GET that follows redirects by hand so that every hop is validated. */
export async function safeFetch(
  input: string,
  options: { maxBytes: number; fetchImpl?: FetchImpl; timeoutMs?: number }
): Promise<FetchResult> {
  const doFetch: FetchImpl = options.fetchImpl ?? ((u, init) => fetch(u, init));
  const signal = AbortSignal.timeout(options.timeoutMs ?? 8000);
  let url = assertPublicUrl(input);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await doFetch(url.href, {
      redirect: "manual",
      signal,
      headers: { "User-Agent": "StatusPageImporter/1.0", Accept: "*/*" },
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      await res.body?.cancel();
      const location = res.headers.get("location");
      if (!location) throw new ImportError("Redirect without a destination.");
      url = assertPublicUrl(new URL(location, url).href);
      continue;
    }
    return {
      url,
      status: res.status,
      contentType: (res.headers.get("content-type") ?? "").toLowerCase(),
      bytes: await readCapped(res, options.maxBytes),
    };
  }
  throw new ImportError("Too many redirects.");
}
