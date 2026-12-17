import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { User } from "../models/User";

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().email().transform((email) => email.toLowerCase()),
  password: z.string().min(6),
  role: z.enum(["citizen", "responder", "admin"]).optional(),
});

const loginSchema = z.object({
  email: z.string().email().transform((email) => email.toLowerCase()),
  password: z.string().min(1),
});

authRouter.post("/register", async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid registration data", errors: parsed.error.issues });
    return;
  }

  try {
    if (await User.findOne({ email: parsed.data.email })) {
      res.status(409).json({ message: "Email already in use" });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await User.create({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
      role: parsed.data.role ?? "citizen",
    });
    res.status(201).json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    });
  } catch (error) {
    console.error("[Auth] Registration failed:", error);
    res.status(500).json({ message: "Registration failed" });
  }
});

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Invalid login data", errors: parsed.error.issues });
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    res.status(500).json({ message: "JWT_SECRET is not configured" });
    return;
  }

  try {
    const user = await User.findOne({ email: parsed.data.email });
    if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      res.status(401).json({ message: "Invalid credentials" });
      return;
    }

    const token = jwt.sign({ id: user.id, role: user.role }, secret, { expiresIn: "7d" });
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (error) {
    console.error("[Auth] Login failed:", error);
    res.status(500).json({ message: "Login failed" });
  }
});

authRouter.get("/me", authenticate, async (req, res) => {
  try {
    const user = await User.findById(req.user?.id).select("-passwordHash");
    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }
    res.json(user);
  } catch (error) {
    console.error("[Auth] Failed to fetch current user:", error);
    res.status(500).json({ message: "Failed to fetch user" });
  }
});
