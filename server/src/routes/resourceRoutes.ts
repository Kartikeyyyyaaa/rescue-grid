import { Router } from "express";
import mongoose from "mongoose";
import type { Server } from "socket.io";
import { z } from "zod";
import { authenticate, requireRole } from "../middleware/auth";
import { Resource } from "../models/Resource";

const resourceSchema = z.object({
  name: z.string().trim().min(1),
  type: z.enum(["AMBULANCE", "FIRE_TRUCK", "BOAT", "MEDICAL_KIT", "RESCUE_GEAR", "OTHER"]),
  quantity: z.number().min(0),
  availableQuantity: z.number().min(0),
  status: z.enum(["AVAILABLE", "DEPLOYED", "LOW_STOCK", "MAINTENANCE"]).optional(),
  location: z.string().optional(),
});

const resourceUpdateSchema = resourceSchema.partial();

export function resourceRouter(io: Server): Router {
  const router = Router();

  router.get("/", authenticate, async (_req, res) => {
    try {
      res.json(await Resource.find().sort({ name: 1 }));
    } catch (error) {
      console.error("[Resources] Failed to list resources:", error);
      res.status(500).json({ message: "Failed to list resources" });
    }
  });

  router.post("/", authenticate, requireRole("admin"), async (req, res) => {
    const parsed = resourceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: "Invalid resource", errors: parsed.error.issues });
      return;
    }
    if (parsed.data.availableQuantity > parsed.data.quantity) {
      res.status(400).json({ message: "Available quantity cannot exceed quantity" });
      return;
    }
    try {
      const resource = await Resource.create(parsed.data);
      io.emit("resource:updated", resource);
      res.status(201).json(resource);
    } catch (error) {
      console.error("[Resources] Failed to create resource:", error);
      res.status(500).json({ message: "Failed to create resource" });
    }
  });

  router.patch("/:id", authenticate, requireRole("admin"), async (req, res) => {
    const parsed = resourceUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: "Invalid resource", errors: parsed.error.issues });
      return;
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      res.status(400).json({ message: "Invalid resource id" });
      return;
    }
    try {
      const resource = await Resource.findById(req.params.id);
      if (!resource) {
        res.status(404).json({ message: "Resource not found" });
        return;
      }
      const quantity = parsed.data.quantity ?? resource.quantity;
      const availableQuantity = parsed.data.availableQuantity ?? resource.availableQuantity;
      if (availableQuantity > quantity) {
        res.status(400).json({ message: "Available quantity cannot exceed quantity" });
        return;
      }
      Object.assign(resource, parsed.data);
      await resource.save();
      io.emit("resource:updated", resource);
      res.json(resource);
    } catch (error) {
      console.error("[Resources] Failed to update resource:", error);
      res.status(500).json({ message: "Failed to update resource" });
    }
  });

  router.delete("/:id", authenticate, requireRole("admin"), async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      res.status(400).json({ message: "Invalid resource id" });
      return;
    }
    try {
      const resource = await Resource.findByIdAndDelete(req.params.id);
      if (!resource) {
        res.status(404).json({ message: "Resource not found" });
        return;
      }
      io.emit("resource:deleted", { _id: resource._id });
      res.status(204).send();
    } catch (error) {
      console.error("[Resources] Failed to delete resource:", error);
      res.status(500).json({ message: "Failed to delete resource" });
    }
  });

  return router;
}
