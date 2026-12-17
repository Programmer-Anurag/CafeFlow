import { Request, Response, NextFunction } from "express";
import { prisma } from "../config/prisma.js";
import { hashToken } from "../utils/token.js";

/**
 * Express middleware that validates customer session via HTTP-only cookie or Bearer header.
 */
export async function requireCustomerAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    let rawToken: string | undefined;

    // 1. Check HTTP-only cookie (primary browser mechanism)
    if (req.cookies && typeof req.cookies.customer_session === "string") {
      rawToken = req.cookies.customer_session.trim();
    }

    // 2. Fall back to Authorization header (Bearer <token>)
    if (!rawToken && req.headers.authorization) {
      const authHeader = req.headers.authorization;
      if (authHeader.startsWith("Bearer ")) {
        rawToken = authHeader.split(" ")[1]?.trim();
      }
    }

    if (!rawToken) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Please log in.",
      });
    }

    const tokenHash = hashToken(rawToken);

    const session = await prisma.customerSession.findUnique({
      where: { tokenHash },
      include: {
        customer: true,
      },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date()
    ) {
      return res.status(401).json({
        success: false,
        message: "Session is invalid, expired, or revoked. Please log in again.",
      });
    }

    req.customer = session.customer;
    req.customerSession = session;
    return next();
  } catch (error) {
    console.error("[Customer Auth Middleware Error]:", error);
    return res.status(500).json({
      success: false,
      message: "Internal authentication error.",
    });
  }
}
