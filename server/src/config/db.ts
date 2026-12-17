import mongoose from "mongoose";

export async function connectDatabase(): Promise<void> {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    throw new Error("MONGODB_URI is not configured");
  }

  try {
    await mongoose.connect(uri);
    console.log("[DB] MongoDB connected");
  } catch (error) {
    console.error("[DB] MongoDB connection failed:", error instanceof Error ? error.message : error);
    throw error;
  }
}
