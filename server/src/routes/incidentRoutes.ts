import { Router } from "express";
import mongoose from "mongoose";
import type { Server } from "socket.io";
import { z } from "zod";
import { authenticate, requireRole } from "../middleware/auth";
import { Incident } from "../models/Incident";
import { User } from "../models/User";
import { Resource } from "../models/Resource";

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

const allocationSchema = z.object({
  resourceId: z.string(),
  quantity: z.number().int().positive(),
});

function populatedIncident(query: mongoose.Query<any, any>) {
  return query
    .populate("reportedBy", "name")
    .populate("assignedTo", "name")
    .populate("allocatedResources.resource", "name type status availableQuantity");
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

  router.get("/analytics", authenticate, requireRole("admin"), async (_req, res) => {
    try {
      const [statusCounts, severityCounts, resolutionStats, recentResolved, responderCounts] = await Promise.all([
        Incident.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
        Incident.aggregate([{ $group: { _id: "$severity", count: { $sum: 1 } } }]),
        Incident.aggregate([
          { $match: { status: "RESOLVED", resolvedAt: { $exists: true } } },
          {
            $project: {
              durationMinutes: {
                $divide: [{ $subtract: ["$resolvedAt", "$createdAt"] }, 60000],
              },
            },
          },
          { $group: { _id: null, average: { $avg: "$durationMinutes" } } },
        ]),
        Incident.find({ status: "RESOLVED" })
          .sort({ resolvedAt: -1 })
          .limit(10)
          .populate("assignedTo", "name")
          .select("title severity resolvedAt assignedTo"),
        Promise.all([
          User.countDocuments({ role: "responder" }),
          User.countDocuments({ role: "responder", availability: "AVAILABLE" }),
        ]),
      ]);

      const statusMap = Object.fromEntries(statusCounts.map((item) => [item._id, item.count]));
      const severityMap = Object.fromEntries(severityCounts.map((item) => [item._id, item.count]));
      const totalIncidents = statusCounts.reduce((sum, item) => sum + item.count, 0);
      res.json({
        totalIncidents,
        byStatus: statusMap,
        bySeverity: severityMap,
        averageResolutionMinutes: resolutionStats[0]?.average ? Math.round(resolutionStats[0].average) : 0,
        recentResolved: recentResolved.map((incident) => ({
          _id: incident._id,
          title: incident.title,
          severity: incident.severity,
          resolvedAt: incident.resolvedAt,
          assignedTo: incident.assignedTo,
        })),
        activeResponders: responderCounts[0],
        availableResponders: responderCounts[1],
      });
    } catch (error) {
      console.error("[Incidents] Failed to build analytics:", error);
      res.status(500).json({ message: "Failed to build analytics" });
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
      const incident = await Incident.findById(req.params.id);
      if (!incident) {
        res.status(404).json({ message: "Incident not found" });
        return;
      }
      if (parsed.data.status === "RESOLVED" && incident.allocatedResources.length) {
        const releases = new Map<string, number>();
        for (const allocation of incident.allocatedResources) {
          const id = allocation.resource.toString();
          releases.set(id, (releases.get(id) ?? 0) + allocation.quantity);
        }
        for (const [resourceId, quantity] of releases) {
          const resource = await Resource.findById(resourceId);
          if (resource) {
            resource.availableQuantity = Math.min(resource.quantity, resource.availableQuantity + quantity);
            resource.status = resource.availableQuantity === 0
              ? "DEPLOYED"
              : resource.availableQuantity <= 2
                ? "LOW_STOCK"
                : "AVAILABLE";
            await resource.save();
            io.emit("resource:updated", resource);
          }
        }
        incident.allocatedResources = [];
      }
      incident.status = parsed.data.status;
      if (parsed.data.status === "RESOLVED") {
        incident.resolvedAt = new Date();
      }
      await incident.save();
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

  router.post("/:id/resources", authenticate, requireRole("admin", "responder"), async (req, res) => {
    const parsed = allocationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: "Invalid resource allocation", errors: parsed.error.issues });
      return;
    }
    if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(parsed.data.resourceId)) {
      res.status(400).json({ message: "Invalid id" });
      return;
    }
    try {
      const incident = await Incident.findById(req.params.id);
      if (!incident) {
        res.status(404).json({ message: "Incident not found" });
        return;
      }
      if (!["OPEN", "DISPATCHED"].includes(incident.status)) {
        res.status(400).json({ message: "Resources can only be allocated to open or dispatched incidents" });
        return;
      }
      const resource = await Resource.findById(parsed.data.resourceId);
      if (!resource) {
        res.status(404).json({ message: "Resource not found" });
        return;
      }
      if (resource.availableQuantity < parsed.data.quantity) {
        res.status(400).json({ message: "Insufficient resource stock" });
        return;
      }
      resource.availableQuantity -= parsed.data.quantity;
      resource.status = resource.availableQuantity === 0
        ? "DEPLOYED"
        : resource.availableQuantity <= 2
          ? "LOW_STOCK"
          : "AVAILABLE";
      await resource.save();
      incident.allocatedResources.push({
        resource: resource._id,
        quantity: parsed.data.quantity,
      });
      await incident.save();
      io.emit("resource:updated", resource);
      const populated = await populatedIncident(Incident.findById(incident._id));
      io.emit("incident:updated", populated);
      res.json(populated);
    } catch (error) {
      console.error("[Incidents] Failed to allocate resource:", error);
      res.status(500).json({ message: "Failed to allocate resource" });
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
