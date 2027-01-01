import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadPublicStatusPage } from "@/lib/public-page";
import { getAppUrl } from "@/lib/utils";
import { PublicStatusPageClient } from "@/components/public/PublicStatusPageClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const loaded = await loadPublicStatusPage(slug, 0, false);
  if (!loaded) return { title: "Status Page Not Found" };
  return {
    title: loaded.page.name,
    description: loaded.page.description || `Live status for ${loaded.page.name}`,
    icons: loaded.page.faviconUrl ? { icon: loaded.page.faviconUrl } : undefined,
  };
}

export default async function PublicStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ offset?: string; subscribed?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const offset = Number.parseInt(sp.offset || "0", 10) || 0;

  const loaded = await loadPublicStatusPage(slug, offset, true);
  if (!loaded) {
    notFound();
  }

  return (
    <PublicStatusPageClient
      page={loaded.page}
      groups={loaded.groups}
      components={loaded.components}
      activeIncidents={loaded.activeIncidents}
      overall={loaded.overall}
      windowOffset={loaded.windowOffset}
      rangeLabel={loaded.rangeLabel}
      appUrl={getAppUrl()}
      subscribedBanner={sp.subscribed}
    />
  );
}
