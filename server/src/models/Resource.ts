import { Schema, model, models, type Model } from "mongoose";

export type ResourceType = "AMBULANCE" | "FIRE_TRUCK" | "BOAT" | "MEDICAL_KIT" | "RESCUE_GEAR" | "OTHER";
export type ResourceStatus = "AVAILABLE" | "DEPLOYED" | "LOW_STOCK" | "MAINTENANCE";

export interface IResource {
  name: string;
  type: ResourceType;
  quantity: number;
  availableQuantity: number;
  status: ResourceStatus;
  location?: string;
  createdAt: Date;
  updatedAt: Date;
}

const resourceSchema = new Schema<IResource>(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ["AMBULANCE", "FIRE_TRUCK", "BOAT", "MEDICAL_KIT", "RESCUE_GEAR", "OTHER"], required: true },
    quantity: { type: Number, required: true, min: 0 },
    availableQuantity: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["AVAILABLE", "DEPLOYED", "LOW_STOCK", "MAINTENANCE"], default: "AVAILABLE" },
    location: { type: String, trim: true },
  },
  { timestamps: true },
);

export const Resource = (models.Resource as Model<IResource> | undefined) ?? model<IResource>("Resource", resourceSchema);
