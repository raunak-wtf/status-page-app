import assert from "node:assert/strict";
import { test } from "node:test";
import { prepareImport } from "../src/lib/status-import/apply.ts";
import { parseHtmlBranding } from "../src/lib/status-import/html.ts";
import { sniffImageType } from "../src/lib/status-import/images.ts";
import {
  limitItems,
  parseBetterStack,
  parseIncidentIo,
  parseInstatus,
  parseStatuspage,
} from "../src/lib/status-import/parsers.ts";
import { planImport } from "../src/lib/status-import/plan.ts";
import { previewStatusPage } from "../src/lib/status-import/preview.ts";
import { assertPublicUrl, safeFetch, type FetchImpl } from "../src/lib/status-import/safe-fetch.ts";
import type { ImportItem, ImportSelection } from "../src/lib/status-import/types.ts";

const names = (items: ImportItem[]) =>
  items.map((i) => (i.type === "group" ? [i.name, ...i.components.map((c) => c.name)] : i.name));

const incidentIo = {
  summary: {
    name: "Acme",
    logo_url: "https://cdn.example.com/logo.png",
    darkmode_logo_url: "https://cdn.example.com/dark.png",
    favicon_url: "https://cdn.example.com/fav.png",
    terms_of_service_url: "https://www.example.com/terms",
    privacy_policy_url: "javascript:alert(1)",
    structure: {
      items: [
        { component: { component_id: "a", name: "Website", hidden: false } },
        { component: { component_id: "h", name: "Secret", hidden: true } },
        {
          group: {
            id: "g",
            name: "APIs",
            description: "All APIs",
            hidden: false,
            components: [
              { component_id: "b", name: "Chat", hidden: false },
              { component_id: "c", name: "Old", hidden: true },
            ],
          },
        },
        { group: { id: "x", name: "Hidden", hidden: true, components: [] } },
      ],
    },
  },
};

test("incident.io: order, groups, hidden entries and unsafe links", () => {
  const parsed = parseIncidentIo(incidentIo)!;
  assert.deepEqual(names(parsed.items), ["Website", ["APIs", "Chat"]]);
  assert.equal(parsed.darkLogoUrl, "https://cdn.example.com/dark.png");
  assert.equal(parsed.termsUrl, "https://www.example.com/terms");
  assert.equal(parsed.privacyUrl, "");
  assert.equal(parseIncidentIo({ page: {}, components: [] }), null);
});

test("Statuspage: groups by group_id, ordered by position", () => {
  const parsed = parseStatuspage({
    page: { name: "CF" },
    components: [
      { id: "2", name: "Child B", group: false, group_id: "g", position: 2 },
      { id: "g", name: "Sites", group: true, group_id: null, position: 2 },
      { id: "s", name: "Solo", group: false, group_id: null, position: 1 },
      { id: "1", name: "Child A", group: false, group_id: "g", position: 1 },
      { id: "e", name: "Empty", group: true, group_id: null, position: 3 },
    ],
  })!;
  assert.deepEqual(names(parsed.items), ["Solo", ["Sites", "Child A", "Child B"]]);
  // incident.io's imitation of this API has no group flag.
  assert.equal(parseStatuspage({ page: {}, components: [{ id: "a", name: "A" }] }), null);
});

test("Instatus: components carry their group", () => {
  const parsed = parseInstatus({
    components: [
      { id: "1", name: "Website", group: { id: "g", name: "IT" } },
      { id: "2", name: "Docs", group: null },
      { id: "3", name: "App", group: { id: "g", name: "IT" } },
      { id: "g", name: "IT", group: null },
    ],
  })!;
  assert.deepEqual(names(parsed.items), [["IT", "Website", "App"], "Docs"]);
});

test("Better Stack: sections and resources in position order", () => {
  const resource = (id: string, name: string, section: number | null, position: number) => ({
    id,
    type: "status_page_resource",
    attributes: { public_name: name, status_page_section_id: section, position },
  });
  const parsed = parseBetterStack({
    data: {
      type: "status_page",
      attributes: { company_name: "BS", logo_url: "https://cdn.example.com/l.png" },
    },
    included: [
      { id: "2", type: "status_page_section", attributes: { name: "Cloud", position: 1 } },
      { id: "1", type: "status_page_section", attributes: { name: "Core ", position: 0 } },
      resource("b", "API", 1, 1),
      resource("a", "Web", 1, 0),
      resource("c", "Edge", 2, 0),
      resource("d", "Loose", null, 0),
    ],
  })!;
  assert.deepEqual(names(parsed.items), ["Loose", ["Core", "Web", "API"], ["Cloud", "Edge"]]);
  assert.equal(parsed.logoUrl, "https://cdn.example.com/l.png");
});

test("names are cut to the route limits and large pages are capped", () => {
  const long = parseInstatus({
    components: [{ id: "1", name: "n".repeat(200), group: { id: "g", name: "g".repeat(200) } }],
  })!.items[0];
  assert.ok(long.type === "group" && long.name.length === 80 && long.components[0].name.length === 100);
  const many = Array.from({ length: 600 }, (_, i) => ({
    type: "component" as const,
    sourceId: `${i}`,
    name: `c${i}`,
    description: "",
  }));
  const limited = limitItems(many);
  assert.equal(limited.items.length, 500);
  assert.equal(limited.truncated, true);
});

const html = `<html><head><title>Acme status</title>
<link rel="shortcut icon" href="/favicon.png"><script>'<a href="/terms">Terms</a>'</script></head>
<body><div class="header__logo"><a href="/"><img src="/brand.svg"></a></div>
<a href="https://policies.google.com/privacy">Privacy Policy</a>
<footer><a href="https://www.atlassian.com/legal/terms">Terms of Service</a>
<a href="https://acme.example/legal/privacy">Privacy&nbsp;Policy</a>
<a href="/terms-of-service"><span>Legal</span></a>
<a href="https://www.atlassian.com/software/statuspage">Powered by Atlassian</a></footer></body></html>`;

test("HTML fallback: branding, relative URLs and no vendor legal links", () => {
  assert.deepEqual(parseHtmlBranding(html, "https://status.acme.example/"), {
    pageName: "Acme status",
    logoUrl: "https://status.acme.example/brand.svg",
    darkLogoUrl: "",
    faviconUrl: "https://status.acme.example/favicon.png",
    termsUrl: "https://status.acme.example/terms-of-service",
    privacyUrl: "https://acme.example/legal/privacy",
  });
  const own = parseHtmlBranding(html, "https://status.atlassian.com/");
  assert.equal(own.termsUrl, "https://www.atlassian.com/legal/terms");
});

test("URL guard", () => {
  for (const url of [
    "ftp://example.com",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "https://user:pw@example.com",
    "https://example.com:8080",
    "http://localhost",
    "http://localhost./",
    "http://intranet",
    "http://db.internal",
    "http://printer.local",
    "http://127.0.0.1",
    "http://2130706433",
    "http://0x7f.1",
    "http://10.1.2.3",
    "http://172.31.0.1",
    "http://192.168.1.1",
    "http://169.254.169.254",
    "http://100.64.0.1",
    "http://0.0.0.0",
    "http://[::1]",
    "http://[::ffff:127.0.0.1]",
    "http://[fd00::1]",
    "http://[fe80::1]",
    "http://[2002:7f00:1::]",
  ]) {
    assert.throws(() => assertPublicUrl(url), url);
  }
  for (const url of [
    "https://status.cognixai.in/",
    "http://example.com:80",
    "https://8.8.8.8",
    "https://[2606:4700::1111]",
  ]) {
    assert.doesNotThrow(() => assertPublicUrl(url), url);
  }
});

const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });

test("redirects are validated on every hop and limited", async () => {
  const seen: string[] = [];
  const toPrivate: FetchImpl = async (url, init) => {
    seen.push(url);
    assert.equal(init.redirect, "manual");
    return redirect("http://169.254.169.254/latest/meta-data");
  };
  await assert.rejects(
    safeFetch("https://example.com", { maxBytes: 10, fetchImpl: toPrivate }),
    /Private or local/
  );
  assert.deepEqual(seen, ["https://example.com/"]);
  await assert.rejects(previewStatusPage("https://example.com", toPrivate), /Private or local/);

  let hops = 0;
  const loop: FetchImpl = async () => redirect(`/next${++hops}`);
  await assert.rejects(
    safeFetch("https://example.com", { maxBytes: 10, fetchImpl: loop }),
    /Too many redirects/
  );
  assert.equal(hops, 6);

  await assert.rejects(
    safeFetch("https://example.com", { maxBytes: 3, fetchImpl: async () => new Response("1234") }),
    /too large/
  );
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);

const site: FetchImpl = async (url) => {
  if (url === "https://old.example.com/") return redirect("https://status.example.com/");
  if (url === "https://status.example.com/") return new Response(html);
  if (url === "https://status.example.com/proxy/status.example.com") {
    return Response.json(incidentIo);
  }
  if (url === "https://cdn.example.com/dark.png") return new Response(PNG);
  if (url === "https://cdn.example.com/fav.png") {
    return new Response("<html>", { headers: { "content-type": "text/html" } });
  }
  return new Response("not found", { status: 404 });
};

test("preview follows an old address and fills gaps from the HTML", async () => {
  const preview = await previewStatusPage("old.example.com", site);
  assert.equal(preview.provider, "incident.io");
  assert.equal(preview.termsUrl, "https://www.example.com/terms");
  assert.equal(preview.privacyUrl, "https://acme.example/legal/privacy");
  await assert.rejects(
    previewStatusPage("https://nothing.example.com", async () => new Response("<html></html>")),
    /Supported platforms/
  );
});

test("image types come from the bytes", () => {
  assert.equal(sniffImageType(PNG), "image/png");
  assert.equal(
    sniffImageType(new TextEncoder().encode('<?xml version="1.0"?>\n<!-- a --><svg xmlns="x"/>')),
    "image/svg+xml"
  );
  assert.equal(sniffImageType(new TextEncoder().encode("<html><svg/></html>")), null);
});

let ids = 0;
const newId = (prefix: string) => `${prefix}_${++ids}`;
const everything: ImportSelection = {
  componentIds: ["a", "b"],
  logo: true,
  favicon: true,
  terms: true,
  privacy: true,
};

test("apply appends, reuses groups and makes re-import a no-op", async () => {
  const groups = [{ id: "grp_old", name: "apis", sortOrder: 4 }];
  const components = [{ name: "Website", groupId: "grp_old", sortOrder: 7 }];
  const uploads: string[] = [];
  const deps = {
    newId,
    fetchImpl: site,
    upload: async (file: File, folder: string) => {
      uploads.push(`${folder}:${file.type}`);
      return `/api/assets/${folder}/x.png`;
    },
  };
  const first = await prepareImport(
    "status.example.com",
    everything,
    { theme: "dark", groups, components },
    deps
  );
  // "Website" exists only inside a group, so the ungrouped one is new.
  assert.deepEqual(
    first.components.map((c) => [c.name, c.groupId, c.sortOrder]),
    [
      ["Website", null, 8],
      ["Chat", "grp_old", 9],
    ]
  );
  assert.deepEqual(first.groups, []);
  assert.deepEqual(first.pagePatch, {
    termsOfServiceUrl: "https://www.example.com/terms",
    privacyPolicyUrl: "https://acme.example/legal/privacy",
    logoUrl: "/api/assets/logos/x.png",
  });
  assert.deepEqual(uploads, ["logos:image/png"]);
  assert.deepEqual(first.warnings, ["Favicon could not be imported."]);

  const again = await prepareImport(
    "status.example.com",
    everything,
    { theme: "dark", groups, components: [...components, ...first.components] },
    { ...deps, upload: null }
  );
  assert.equal(again.components.length + again.groups.length, 0);
  assert.equal(again.skipped, 2);
  assert.match(again.warnings[0], /storage is not configured/);
});

test("plan creates only groups that receive a selected component", () => {
  const { items } = parseIncidentIo(incidentIo)!;
  assert.equal(planImport(items, ["a"], [], [], newId).groups.length, 0);
  const plan = planImport(items, ["b", "unknown"], [], [], newId);
  assert.equal(plan.groups[0].name, "APIs");
  assert.equal(plan.components[0].groupId, plan.groups[0].id);
});
