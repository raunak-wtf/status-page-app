import { notFound } from "next/navigation";
import { loadPublicStatusPage } from "@/lib/public-page";
import { HistoryClient } from "@/components/public/HistoryClient";

export const dynamic = "force-dynamic";

export default async function PublicHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ offset?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const offset = Number.parseInt(sp.offset || "0", 10) || 0;

  const loaded = await loadPublicStatusPage(slug, offset, false);
  if (!loaded) {
    notFound();
  }

  return (
    <HistoryClient
      page={loaded.page}
      components={loaded.components.map((c) => ({ id: c.id, name: c.name }))}
      incidents={loaded.incidents}
      windowOffset={loaded.windowOffset}
      rangeLabel={loaded.rangeLabel}
    />
  );
}
