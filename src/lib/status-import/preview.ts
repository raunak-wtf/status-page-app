import { parseHtmlBranding } from "./html.ts";
import {
  limitItems,
  parseBetterStack,
  parseIncidentIo,
  parseInstatus,
  parseStatuspage,
  type Parsed,
} from "./parsers.ts";
import { assertPublicUrl, BlockedUrlError, safeFetch, type FetchImpl } from "./safe-fetch.ts";
import { ImportError, type ImportPreview, type Provider } from "./types.ts";

const MAX_TEXT_BYTES = 3 * 1024 * 1024;

// incident.io goes first: it also serves a partial Statuspage API without groups.
const PROVIDERS: {
  provider: Provider;
  path: (host: string) => string;
  parse: (json: unknown) => Parsed | null;
}[] = [
  { provider: "incident.io", path: (host) => `/proxy/${host}`, parse: parseIncidentIo },
  { provider: "statuspage", path: () => "/api/v2/components.json", parse: parseStatuspage },
  { provider: "instatus", path: () => "/v2/components.json", parse: parseInstatus },
  { provider: "betterstack", path: () => "/index.json", parse: parseBetterStack },
];

export async function previewStatusPage(
  input: string,
  fetchImpl?: FetchImpl
): Promise<ImportPreview> {
  const trimmed = input.trim();
  const start = assertPublicUrl(
    /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  );

  // Errors other than a blocked URL only mean that this particular request is no use.
  async function text(url: string) {
    try {
      const res = await safeFetch(url, { maxBytes: MAX_TEXT_BYTES, fetchImpl });
      return res.status === 200 ? { url: res.url, body: new TextDecoder().decode(res.bytes) } : null;
    } catch (err) {
      if (err instanceof BlockedUrlError) throw err;
      return null;
    }
  }

  // The HTML request also tells where an old address redirects to.
  const page = await text(start.href);
  const base = page?.url ?? start;

  for (const { provider, path, parse } of PROVIDERS) {
    const res = await text(new URL(path(base.host), base.origin).href);
    if (!res) continue;
    let parsed: Parsed | null;
    try {
      parsed = parse(JSON.parse(res.body));
    } catch {
      continue;
    }
    if (!parsed) continue;

    const html = page ? parseHtmlBranding(page.body, page.url.href) : null;
    const { items, truncated } = limitItems(parsed.items);
    const logoUrl = parsed.logoUrl || html?.logoUrl || "";
    return {
      provider,
      pageName: parsed.pageName || html?.pageName || base.hostname,
      logoUrl,
      darkLogoUrl: parsed.darkLogoUrl || logoUrl,
      faviconUrl: parsed.faviconUrl || html?.faviconUrl || "",
      termsUrl: parsed.termsUrl || html?.termsUrl || "",
      privacyUrl: parsed.privacyUrl || html?.privacyUrl || "",
      items,
      warnings: truncated ? ["This page is very large, so only part of it can be imported."] : [],
    };
  }

  throw new ImportError(
    page
      ? "Unsupported status page. Supported platforms are incident.io, Atlassian Statuspage, Instatus and Better Stack."
      : "Could not load that page. Check the URL and try again."
  );
}
