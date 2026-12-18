import "dotenv/config";
import cors from "cors";
import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { connectDatabase } from "./config/db";
import { authRouter } from "./routes/authRoutes";
import { incidentRouter } from "./routes/incidentRoutes";
import { resourceRouter } from "./routes/resourceRoutes";
import { userRouter } from "./routes/userRoutes";

const app = express();
const httpServer = createServer(app);
const clientOrigin = process.env.CLIENT_ORIGIN || "*";

const io = new Server(httpServer, {
  cors: {
    origin: clientOrigin,
    methods: ["GET", "POST", "PATCH"],
  },
});

app.use(cors({ origin: clientOrigin }));
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/incidents", incidentRouter(io));
app.use("/api/users", userRouter(io));
app.use("/api/resources", resourceRouter(io));

const port = Number(process.env.PORT) || 3001;

async function start(): Promise<void> {
  await connectDatabase();
  httpServer.listen(port, () => {
    console.log(`[Server] Listening on port ${port}`);
  });
}

start().catch(() => {
  process.exit(1);
});
