import { Router } from "express";
import type { Server } from "socket.io";
import { z } from "zod";
import { authenticate, requireRole } from "../middleware/auth";
import { User } from "../models/User";

const availabilitySchema = z.object({
  availability: z.enum(["AVAILABLE", "BUSY", "OFFLINE"]),
});

export function userRouter(io: Server): Router {
  const router = Router();

  router.get("/responders", authenticate, requireRole("admin", "responder"), async (_req, res) => {
    try {
      const responders = await User.find({ role: "responder" })
        .select("_id name email role availability unitType")
        .sort({ name: 1 });
      res.json(responders);
    } catch (error) {
      console.error("[Users] Failed to list responders:", error);
      res.status(500).json({ message: "Failed to list responders" });
    }
  });

  router.patch("/me/availability", authenticate, requireRole("responder", "admin"), async (req, res) => {
    const parsed = availabilitySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ message: "Invalid availability", errors: parsed.error.issues });
      return;
    }

    try {
      const user = await User.findByIdAndUpdate(
        req.user!.id,
        { $set: { availability: parsed.data.availability } },
        { new: true, runValidators: true },
      ).select("_id name email role availability unitType");
      if (!user) {
        res.status(404).json({ message: "User not found" });
        return;
      }
      io.emit("responder:updated", user);
      res.json(user);
    } catch (error) {
      console.error("[Users] Failed to update availability:", error);
      res.status(500).json({ message: "Failed to update availability" });
    }
  });

  return router;
}
