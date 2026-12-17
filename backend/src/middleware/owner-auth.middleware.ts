import { Request, Response, NextFunction } from "express";
import { prisma } from "../config/prisma.js";
import { verifyOwnerToken } from "../utils/token.js";
import { UserRole } from "../generated/prisma/enums.js";

/**
 * Express middleware that validates owner session via HTTP-only cookie (`owner_session`)
 * or Authorization Bearer token.
 */
export async function requireOwnerAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    let rawToken: string | undefined;

    if (req.cookies && typeof req.cookies.owner_session === "string") {
      rawToken = req.cookies.owner_session.trim();
    }

    if (!rawToken && req.headers.authorization) {
      const authHeader = req.headers.authorization;
      if (authHeader.startsWith("Bearer ")) {
        rawToken = authHeader.split(" ")[1]?.trim();
      }
    }

    if (!rawToken) {
      return res.status(401).json({
        success: false,
        message: "Owner authentication required. Please log in.",
      });
    }

    const payload = verifyOwnerToken(rawToken);
    if (!payload) {
      return res.status(401).json({
        success: false,
        message: "Owner session is invalid or expired. Please log in again.",
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
    });

    if (!user || !user.isActive || user.role !== UserRole.OWNER) {
      return res.status(403).json({
        success: false,
        message: "Access denied. Owner account is inactive or unauthorized.",
      });
    }

    req.user = user;
    return next();
  } catch (error) {
    console.error("[Owner Auth Middleware Error]:", error);
    return res.status(500).json({
      success: false,
      message: "Internal owner authentication error.",
    });
  }
}
