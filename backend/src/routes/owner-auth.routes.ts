import { Router, Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { ownerLoginSchema } from "../validators/owner.validator.js";
import { comparePassword } from "../utils/password.js";
import { signOwnerToken } from "../utils/token.js";
import { requireOwnerAuth } from "../middleware/owner-auth.middleware.js";
import { UserRole } from "../generated/prisma/enums.js";

const router = Router();

const OWNER_SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * POST /api/owner/auth/login
 * Authenticates the cafe owner with email and password, issuing an HTTP-only cookie + token.
 */
router.post("/login", async (req: Request, res: Response) => {
  try {
    const parseResult = ownerLoginSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        message: parseResult.error.issues[0]?.message || "Invalid credentials.",
        errors: parseResult.error.issues,
      });
    }

    const { email, password } = parseResult.data;

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.isActive || user.role !== UserRole.OWNER) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const isPasswordValid = await comparePassword(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const token = signOwnerToken(
      user.id,
      user.role,
      Math.floor(OWNER_SESSION_MAX_AGE_MS / 1000)
    );

    res.cookie("owner_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: OWNER_SESSION_MAX_AGE_MS,
    });

    return res.status(200).json({
      success: true,
      message: "Owner logged in successfully.",
      token,
      owner: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("[Owner Auth] login failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to log in. Please try again.",
    });
  }
});

/**
 * GET /api/owner/auth/me
 * Returns the authenticated owner's profile.
 */
router.get("/me", requireOwnerAuth, async (req: Request, res: Response) => {
  const user = req.user!;
  return res.status(200).json({
    success: true,
    data: {
      owner: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isActive: user.isActive,
        createdAt: user.createdAt,
      },
    },
  });
});

/**
 * POST /api/owner/auth/logout
 * Clears the owner session cookie.
 */
router.post("/logout", requireOwnerAuth, async (_req: Request, res: Response) => {
  res.clearCookie("owner_session", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
  });

  return res.status(200).json({
    success: true,
    message: "Owner logged out successfully.",
  });
});

export default router;
