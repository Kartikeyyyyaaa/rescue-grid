export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type IncidentStatus = "OPEN" | "ASSIGNED" | "DISPATCHED" | "EN_ROUTE" | "RESOLVED";
export type ResponderAvailability = "AVAILABLE" | "BUSY" | "OFFLINE";
export type UnitType = "MEDICAL" | "FIRE" | "RESCUE" | "GENERAL";
export type ResourceType = "AMBULANCE" | "FIRE_TRUCK" | "BOAT" | "MEDICAL_KIT" | "RESCUE_GEAR" | "OTHER";
export type ResourceStatus = "AVAILABLE" | "DEPLOYED" | "LOW_STOCK" | "MAINTENANCE";

export interface Resource {
  _id: string;
  name: string;
  type: ResourceType;
  quantity: number;
  availableQuantity: number;
  status: ResourceStatus;
  location?: string;
  createdAt?: string;
  updatedAt?: string;
  resolvedAt?: string;
}

export interface AnalyticsSummary {
  totalIncidents: number;
  byStatus: Record<string, number>;
  bySeverity: Record<string, number>;
  averageResolutionMinutes: number;
  recentResolved: Array<{
    _id: string;
    title: string;
    severity: Severity;
    resolvedAt?: string;
    assignedTo?: User | string | null;
  }>;
  activeResponders: number;
  availableResponders: number;
}

export interface AllocatedResource {
  resource: Resource | string;
  quantity: number;
}

export interface User {
  _id?: string;
  id?: string;
  name: string;
  email?: string;
  role: "citizen" | "responder" | "admin";
  availability?: ResponderAvailability;
  unitType?: UnitType;
}

export interface Incident {
  _id: string;
  title: string;
  description: string;
  severity: Severity;
  status: IncidentStatus;
  location: {
    lat: number;
    lng: number;
    address?: string;
  };
  reportedBy: User | string;
  assignedTo?: (User | string) | null;
  allocatedResources?: AllocatedResource[];
  createdAt?: string;
  updatedAt?: string;
}
