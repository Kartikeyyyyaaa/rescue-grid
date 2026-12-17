import { Schema, model, models, type Model } from "mongoose";

export type UserRole = "citizen" | "responder" | "admin";

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  availability: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ["citizen", "responder", "admin"], default: "citizen" },
    availability: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const User = (models.User as Model<IUser> | undefined) ?? model<IUser>("User", userSchema);
