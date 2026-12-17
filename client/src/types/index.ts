export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type IncidentStatus = "OPEN" | "ASSIGNED" | "DISPATCHED" | "EN_ROUTE" | "RESOLVED";
export type ResponderAvailability = "AVAILABLE" | "BUSY" | "OFFLINE";
export type UnitType = "MEDICAL" | "FIRE" | "RESCUE" | "GENERAL";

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
  createdAt?: string;
  updatedAt?: string;
}
