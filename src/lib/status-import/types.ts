export type Provider = "incident.io" | "statuspage" | "instatus" | "betterstack";

export interface ImportComponent {
  sourceId: string;
  name: string;
  description: string;
}

export type ImportItem =
  | ({ type: "component" } & ImportComponent)
  | {
      type: "group";
      sourceId: string;
      name: string;
      description: string;
      components: ImportComponent[];
    };

export interface Branding {
  logoUrl: string;
  darkLogoUrl: string;
  faviconUrl: string;
  termsUrl: string;
  privacyUrl: string;
}

export interface ImportPreview extends Branding {
  provider: Provider;
  pageName: string;
  items: ImportItem[];
  warnings: string[];
}

export interface ImportSelection {
  componentIds: string[];
  logo: boolean;
  favicon: boolean;
  terms: boolean;
  privacy: boolean;
}

// Match the zod limits of the components and groups routes.
export const LIMITS = {
  components: 500,
  groups: 100,
  componentName: 100,
  groupName: 80,
  description: 300,
} as const;

/** An error whose message is safe and useful to show to the admin. */
export class ImportError extends Error {}
