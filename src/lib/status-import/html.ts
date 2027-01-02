// Branding fallback read from the page HTML. Regex based: there is no DOM on the server.
import { clean, cleanUrl } from "./parsers.ts";
import type { Branding } from "./types.ts";

const VENDOR_DOMAINS = [
  "atlassian.com",
  "policies.google.com",
  "incident.io",
  "instatus.com",
  "betterstack.com",
  "betteruptime.com",
];

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const decode = (text: string): string =>
  text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] !== "#") return ENTITIES[entity.toLowerCase()] ?? match;
    const code = /^#x/i.test(entity) ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : match;
  });

function attr(tag: string, name: string): string {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return match ? decode(match[1] ?? match[2] ?? match[3] ?? "") : "";
}

/** True for the platform's own legal pages, unless the imported page is that platform's. */
function isVendorLink(href: string, pageHost: string): boolean {
  const host = new URL(href).hostname;
  return VENDOR_DOMAINS.some((domain) => {
    const within = (h: string) => h === domain || h.endsWith(`.${domain}`);
    const owner = domain.split(".").slice(-2).join(".");
    return within(host) && pageHost !== owner && !pageHost.endsWith(`.${owner}`);
  });
}

function findLegalLink(
  anchors: { href: string; text: string }[],
  text: RegExp,
  path: RegExp,
  pageHost: string
): string {
  const usable = anchors.filter((a) => a.href && !isVendorLink(a.href, pageHost));
  const match =
    usable.find((a) => a.text.length <= 60 && text.test(a.text)) ??
    usable.find((a) => path.test(new URL(a.href).pathname));
  return match?.href ?? "";
}

export function parseHtmlBranding(html: string, pageUrl: string): Branding & { pageName: string } {
  const body = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1\s*>/gi, "");
  const pageHost = new URL(pageUrl).hostname;

  const meta = (body.match(/<meta\b[^>]*>/gi) ?? []).find(
    (tag) => attr(tag, "property") === "og:site_name"
  );
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(body)?.[1] ?? "";
  const pageName = clean((meta && attr(meta, "content")) || decode(title), 120);

  const links = (body.match(/<link\b[^>]*>/gi) ?? []).map((tag) => ({
    rel: attr(tag, "rel").toLowerCase().split(/\s+/),
    href: cleanUrl(attr(tag, "href"), pageUrl),
  }));
  const favicon =
    links.find((l) => l.href && l.rel.includes("icon")) ??
    links.find((l) => l.href && l.rel.includes("apple-touch-icon"));

  let logoUrl = "";
  let logoContainerEnd = -1;
  for (const match of body.matchAll(/<[a-z][^>]*>/gi)) {
    const tag = match[0];
    const marker = `${attr(tag, "class")} ${attr(tag, "id")}`;
    if (!/^<img\b/i.test(tag)) {
      if (/logo/i.test(marker) && !/powered/i.test(marker)) logoContainerEnd = match.index + 400;
      continue;
    }
    const alt = attr(tag, "alt");
    const src = cleanUrl(attr(tag, "src"), pageUrl);
    if (!src || /powered/i.test(`${marker} ${alt}`) || isVendorLink(src, pageHost)) continue;
    const looksLikeLogo =
      match.index < logoContainerEnd ||
      /logo/i.test(`${marker} ${alt}`) ||
      /logo/i.test(new URL(src).pathname) ||
      (pageName !== "" && alt !== "" && pageName.toLowerCase().startsWith(alt.toLowerCase()));
    if (looksLikeLogo) {
      logoUrl = src;
      break;
    }
  }

  const anchorsIn = (source: string) =>
    [...source.matchAll(/<a\b([^>]*)>([\s\S]{0,500}?)<\/a>/gi)].map((m) => ({
      href: cleanUrl(attr(m[1], "href"), pageUrl, 300),
      text: clean(decode(m[2].replace(/<[^>]*>/g, " ")), 200),
    }));
  const footer = anchorsIn((body.match(/<footer\b[\s\S]*?<\/footer>/gi) ?? []).join(""));
  const all = anchorsIn(body);
  const legal = (text: RegExp, path: RegExp) =>
    findLegalLink(footer, text, path, pageHost) || findLegalLink(all, text, path, pageHost);

  return {
    pageName,
    logoUrl,
    darkLogoUrl: "",
    faviconUrl: favicon?.href ?? "",
    termsUrl: legal(
      /\bterms\b|\btos\b/i,
      /\/(terms([-_](of[-_])?(service|use))?|tos)(\.html?)?\/?$/i
    ),
    privacyUrl: legal(/\bprivacy\b/i, /privacy/i),
  };
}
