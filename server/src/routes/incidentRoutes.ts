import { Router } from "express";
import mongoose from "mongoose";
import type { Server } from "socket.io";
import { z } from "zod";
import { authenticate, requireRole } from "../middleware/auth";
import { Incident } from "../models/Incident";
import { User } from "../models/User";

const incidentSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  location: z.object({
    lat: z.number(),
    lng: z.number(),
    address: z.string().optional(),
  }),
});

const statusSchema = z.object({
  status: z.enum(["OPEN", "ASSIGNED", "DISPATCHED", "EN_ROUTE", "RESOLVED"]),
});

const assignSchema = z.object({
  assignedTo: z.string(),
});

function populatedIncident(query: mongoose.Query<any, any>) {
  return query.populate("reportedBy", "name").populate("assignedTo", "name");
}

export function incidentRouter(io: Server): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    try {
      const incidents = await populatedIncident(Incident.find()).sort({ createdAt: -1 });
      res.json(incidents);
    } catch (error) {
      console.error("[Incidents] Failed to list incidents:", error);
      res.status(500).json({ message: "Failed to list incidents" });
    }
  });

  router.post("/", authenticate, async (req, res) => {
    const parsed = incidentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: "Invalid incident data", errors: parsed.error.issues });
      return;
    }

    try {
      const location = parsed.data.location.address
        ? parsed.data.location
        : { lat: parsed.data.location.lat, lng: parsed.data.location.lng };
      const incident = await Incident.create({
        ...parsed.data,
        location,
        reportedBy: req.user!.id,
      });
      const populated = await populatedIncident(Incident.findById(incident._id));
      io.emit("incident:created", populated);
      res.status(201).json(populated);
    } catch (error) {
      console.error("[Incidents] Failed to create incident:", error);
      res.status(500).json({ message: "Failed to create incident" });
    }
  });

  router.patch("/:id/status", authenticate, requireRole("responder", "admin"), async (req, res) => {
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: "Invalid status", errors: parsed.error.issues });
      return;
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      res.status(400).json({ message: "Invalid incident id" });
      return;
    }

    try {
      const incident = await Incident.findByIdAndUpdate(
        req.params.id,
        { $set: { status: parsed.data.status } },
        { new: true, runValidators: true },
      );
      if (!incident) {
        res.status(404).json({ message: "Incident not found" });
        return;
      }
      if (parsed.data.status === "RESOLVED" && incident.assignedTo) {
        const responder = await User.findByIdAndUpdate(
          incident.assignedTo,
          { $set: { availability: "AVAILABLE" } },
          { new: true },
        ).select("_id name email role availability unitType");
        if (responder) io.emit("responder:updated", responder);
      }
      const populated = await populatedIncident(Incident.findById(incident._id));
      io.emit("incident:updated", populated);
      res.json(populated);
    } catch (error) {
      console.error("[Incidents] Failed to update status:", error);
      res.status(500).json({ message: "Failed to update incident" });
    }
  });

  router.patch("/:id/assign", authenticate, requireRole("admin"), async (req, res) => {
    const parsed = assignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: "Invalid assignment", errors: parsed.error.issues });
      return;
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      res.status(400).json({ message: "Invalid incident id" });
      return;
    }
    if (!mongoose.isValidObjectId(parsed.data.assignedTo)) {
      res.status(400).json({ message: "Invalid assignee id" });
      return;
    }

    try {
      const responder = await User.findOne({ _id: parsed.data.assignedTo, role: "responder" });
      if (!responder) {
        res.status(404).json({ message: "Responder not found" });
        return;
      }
      const existing = await Incident.findById(req.params.id);
      if (!existing) {
        res.status(404).json({ message: "Incident not found" });
        return;
      }
      const incident = await Incident.findByIdAndUpdate(
        req.params.id,
        {
          $set: {
            assignedTo: parsed.data.assignedTo,
            ...(existing.status === "OPEN" ? { status: "DISPATCHED" } : {}),
          },
        },
        { new: true, runValidators: true },
      );
      if (!incident) {
        res.status(404).json({ message: "Incident not found" });
        return;
      }
      await responder.updateOne({ $set: { availability: "BUSY" } });
      const updatedResponder = await User.findById(responder._id).select("_id name email role availability unitType");
      if (updatedResponder) io.emit("responder:updated", updatedResponder);
      const populated = await populatedIncident(Incident.findById(incident._id));
      io.emit("incident:updated", populated);
      res.json(populated);
    } catch (error) {
      console.error("[Incidents] Failed to assign incident:", error);
      res.status(500).json({ message: "Failed to assign incident" });
    }
  });

  return router;
}
