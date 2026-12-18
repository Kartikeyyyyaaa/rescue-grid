import { Schema, Types, model, models, type Model } from "mongoose";

export type IncidentSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type IncidentStatus = "OPEN" | "ASSIGNED" | "DISPATCHED" | "EN_ROUTE" | "RESOLVED";

export interface IIncident {
  title: string;
  description: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  location: {
    lat: number;
    lng: number;
    address?: string;
  };
  reportedBy: Types.ObjectId;
  assignedTo?: Types.ObjectId | null;
  allocatedResources: Array<{ resource: Types.ObjectId; quantity: number }>;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const incidentSchema = new Schema<IIncident>(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    severity: { type: String, enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL"], required: true },
    status: { type: String, enum: ["OPEN", "ASSIGNED", "DISPATCHED", "EN_ROUTE", "RESOLVED"], default: "OPEN" },
    location: {
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
      address: { type: String },
    },
    reportedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: "User", default: null },
    resolvedAt: { type: Date },
    allocatedResources: {
      type: [{
        resource: { type: Schema.Types.ObjectId, ref: "Resource", required: true },
        quantity: { type: Number, required: true, min: 1 },
      }],
      default: [],
    },
  },
  { timestamps: true },
);

export const Incident = (models.Incident as Model<IIncident> | undefined) ?? model<IIncident>("Incident", incidentSchema);
