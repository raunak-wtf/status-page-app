import { downloadImage } from "./images.ts";
import { planImport, type ExistingComponent, type ExistingGroup, type ImportPlan } from "./plan.ts";
import { previewStatusPage } from "./preview.ts";
import type { FetchImpl } from "./safe-fetch.ts";
import type { ImportSelection } from "./types.ts";

export interface PagePatch {
  logoUrl?: string;
  faviconUrl?: string;
  termsOfServiceUrl?: string;
  privacyPolicyUrl?: string;
}

export interface ApplyDeps {
  newId: (prefix: "grp" | "cmp") => string;
  /** Stores an image and returns its URL. Null when storage is not configured. */
  upload: ((file: File, folder: "logos" | "favicons") => Promise<string>) | null;
  fetchImpl?: FetchImpl;
}

/**
 * Fetches the source again (nothing but ids and flags comes from the client) and
 * works out what to write. The caller writes the result in one transaction.
 */
export async function prepareImport(
  url: string,
  selection: ImportSelection,
  current: { theme: string; groups: ExistingGroup[]; components: ExistingComponent[] },
  deps: ApplyDeps
): Promise<ImportPlan & { pagePatch: PagePatch; warnings: string[] }> {
  const preview = await previewStatusPage(url, deps.fetchImpl);
  const plan = planImport(
    preview.items,
    selection.componentIds,
    current.groups,
    current.components,
    deps.newId
  );
  const pagePatch: PagePatch = {};
  const warnings = [...preview.warnings];

  if (selection.terms && preview.termsUrl) pagePatch.termsOfServiceUrl = preview.termsUrl;
  if (selection.privacy && preview.privacyUrl) pagePatch.privacyPolicyUrl = preview.privacyUrl;

  async function copyImage(label: string, source: string, folder: "logos" | "favicons") {
    if (!source) return undefined;
    if (!deps.upload) {
      warnings.push(`${label} was not imported because file storage is not configured.`);
      return undefined;
    }
    try {
      return await deps.upload(await downloadImage(source, deps.fetchImpl), folder);
    } catch {
      warnings.push(`${label} could not be imported.`);
      return undefined;
    }
  }

  if (selection.logo) {
    const source = current.theme === "light" ? preview.logoUrl : preview.darkLogoUrl;
    const stored = await copyImage("Logo", source, "logos");
    if (stored) pagePatch.logoUrl = stored;
  }
  if (selection.favicon) {
    const stored = await copyImage("Favicon", preview.faviconUrl, "favicons");
    if (stored) pagePatch.faviconUrl = stored;
  }

  return { ...plan, pagePatch, warnings };
}
