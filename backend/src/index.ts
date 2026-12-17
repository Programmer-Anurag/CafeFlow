import express, { Request, Response } from "express";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import { prisma } from "./config/prisma.js";
import serviceRoutes from "./routes/service.routes.js";
import customerAuthRoutes from "./routes/customer-auth.routes.js";
import requestRoutes from "./routes/request.routes.js";
import ownerAuthRoutes from "./routes/owner-auth.routes.js";
import ownerRequestRoutes from "./routes/owner-request.routes.js";
import ownerServiceRoutes from "./routes/owner-service.routes.js";
import whatsappRoutes from "./routes/whatsapp.routes.js";

const app = express();
app.set("trust proxy", 1);
dotenv.config();
app.use(express.json());
app.use(cookieParser());
const PORT = Number(process.env.PORT) || 4000;

app.get("/", (req: Request, res: Response) => {
  res.send("Welcome to homepage");
});

app.get("/about", (req: Request, res: Response) => {
  res.send("Welcome to about page");
});

app.use("/api/auth/customer", customerAuthRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/requests", requestRoutes);
app.use("/api/owner/auth", ownerAuthRoutes);
app.use("/api/owner/requests", ownerRequestRoutes);
app.use("/api/owner/services", ownerServiceRoutes);
app.use("/api/webhooks/whatsapp", whatsappRoutes);



app.get("/health",async(req:Request,res:Response)=>{
    try {
         await prisma.$queryRaw`SELECT 1`;

    return res.status(200).json({
      status: "ok",
      database: "connected",
    });
        
    } catch (error) {
        console.error("[Health Check] Database connection failed:", error);

    return res.status(503).json({
      status: "error",
      database: "disconnected",
    });
        
    }
})

const server=app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});


async function shutdown() {
  console.log("Shutting down server...");

  server.close(async () => {
    try {
      await prisma.$disconnect();
      console.log("Database connection closed.");
      process.exit(0);
    } catch (error) {
      console.error("Error closing database connection:", error);
      process.exit(1);
    }
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);