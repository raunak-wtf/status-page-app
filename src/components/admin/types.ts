import type {
  ComponentGroup,
  ComponentRecord,
  Incident,
  IncidentComponent,
  IncidentTemplate,
  IncidentUpdate,
  Monitor,
  ProblemReport,
  StatusPage,
  Subscriber,
} from "@/db/schema";

export interface EnrichedIncident extends Incident {
  updates: IncidentUpdate[];
  affectedComponents: IncidentComponent[];
}

export interface PageViewStat {
  id: string;
  statusPageId: string;
  day: string;
  views: number;
}

export interface PageDetailPayload {
  page: StatusPage;
  groups: ComponentGroup[];
  components: ComponentRecord[];
  incidents: EnrichedIncident[];
  templates: IncidentTemplate[];
  subscribers: Subscriber[];
  problemReports: ProblemReport[];
  pageViews: PageViewStat[];
  monitors: Monitor[];
}

export interface PageListItem extends StatusPage {
  componentCount: number;
  activeIncidentCount: number;
}
