import { Router, Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import {
  sendOtpSchema,
  verifyOtpSchema,
} from "../validators/auth.validator.js";
import { hashPassword, comparePassword } from "../utils/password.js";
import {
  generateNumericOtp,
  generateRandomToken,
  hashToken,
} from "../utils/token.js";
import { requireCustomerAuth } from "../middleware/customer-auth.middleware.js";

const router = Router();

// Cooldown period between OTP requests (60 seconds)
const OTP_COOLDOWN_MS = 60 * 1000;
// OTP expiry window (10 minutes)
const OTP_EXPIRY_MS = 10 * 60 * 1000;
// Maximum failed attempts before OTP is invalidated
const MAX_OTP_ATTEMPTS = 5;
// Session validity duration (30 days)
const SESSION_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * POST /api/auth/customer/send-otp
 * Generates and sends a 6-digit OTP to the customer's mobile number.
 */
router.post("/send-otp", async (req: Request, res: Response) => {
  try {
    const parseResult = sendOtpSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        message: parseResult.error.issues[0]?.message || "Invalid phone number.",
        errors: parseResult.error.issues,
      });
    }

    const { phone } = parseResult.data;

    // 1. Check rate limit cooldown (e.g. at most 1 OTP per 60 seconds)
    const recentOtp = await prisma.customerPhoneVerification.findFirst({
      where: {
        phone,
        createdAt: {
          gte: new Date(Date.now() - OTP_COOLDOWN_MS),
        },
      },
      orderBy: { createdAt: "desc" },
    });

    if (recentOtp) {
      return res.status(429).json({
        success: false,
        message: "Please wait 60 seconds before requesting another OTP.",
      });
    }

    // 2. Generate 6-digit numeric OTP and salted hash
    const otp = generateNumericOtp(6);
    const otpHash = await hashPassword(otp);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MS);

    // 3. Store hashed OTP in database
    await prisma.customerPhoneVerification.create({
      data: {
        phone,
        otpHash,
        expiresAt,
        purpose: "AUTH",
      },
    });

    // Return devOtp in development or when SHOW_DEV_OTP=true (before SMS gateway is wired)
    const shouldExposeDevOtp =
      process.env.NODE_ENV !== "production" ||
      process.env.SHOW_DEV_OTP === "true";

    return res.status(200).json({
      success: true,
      message: "OTP sent successfully to your mobile number.",
      expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000),
      ...(shouldExposeDevOtp ? { devOtp: otp } : {}),
    });
  } catch (error) {
    console.error("[Customer Auth] send-otp failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to generate OTP. Please try again.",
    });
  }
});

/**
 * POST /api/auth/customer/verify-otp
 * Verifies the OTP, registers/finds customer profile, and issues a session token.
 */
router.post("/verify-otp", async (req: Request, res: Response) => {
  try {
    const parseResult = verifyOtpSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        message: parseResult.error.issues[0]?.message || "Invalid submission.",
        errors: parseResult.error.issues,
      });
    }

    const { phone, otp, fullName } = parseResult.data;

    // 1. Find the latest unconsumed verification entry for this phone
    const verification = await prisma.customerPhoneVerification.findFirst({
      where: {
        phone,
        consumedAt: null,
      },
      orderBy: { createdAt: "desc" },
    });

    if (!verification) {
      return res.status(400).json({
        success: false,
        message: "No active OTP request found. Please request an OTP first.",
      });
    }

    // 2. Check expiration
    if (verification.expiresAt <= new Date()) {
      return res.status(400).json({
        success: false,
        message: "OTP has expired. Please request a new OTP.",
      });
    }

    // 3. Check attempt limit
    if (verification.attemptCount >= MAX_OTP_ATTEMPTS) {
      return res.status(400).json({
        success: false,
        message: "Too many failed attempts. This OTP has been invalidated.",
      });
    }

    // 4. Increment attempt count
    await prisma.customerPhoneVerification.update({
      where: { id: verification.id },
      data: {
        attemptCount: { increment: 1 },
      },
    });

    // 5. Compare OTP against stored hash
    const isMatch = await comparePassword(otp, verification.otpHash);
    if (!isMatch) {
      const remainingAttempts = MAX_OTP_ATTEMPTS - (verification.attemptCount + 1);
      return res.status(400).json({
        success: false,
        message: `Incorrect OTP. ${Math.max(0, remainingAttempts)} attempt(s) remaining.`,
      });
    }

    // 6. Mark OTP as consumed
    await prisma.customerPhoneVerification.update({
      where: { id: verification.id },
      data: {
        consumedAt: new Date(),
      },
    });

    // 7. Find or create customer profile by unique (fullName, phone)
    const customer = await prisma.customer.upsert({
      where: {
        fullName_phone: {
          fullName,
          phone,
        },
      },
      update: {
        phoneVerifiedAt: new Date(),
      },
      create: {
        fullName,
        phone,
        phoneVerifiedAt: new Date(),
      },
    });

    // 8. Generate cryptographically secure session token and hash
    const rawToken = generateRandomToken(32);
    const tokenHash = hashToken(rawToken);
    const sessionExpiresAt = new Date(Date.now() + SESSION_EXPIRY_MS);

    await prisma.customerSession.create({
      data: {
        customerId: customer.id,
        tokenHash,
        expiresAt: sessionExpiresAt,
      },
    });

    // 9. Set HTTP-only secure cookie for web browser clients
    res.cookie("customer_session", rawToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: SESSION_EXPIRY_MS,
    });

    return res.status(200).json({
      success: true,
      message: "Phone number verified successfully.",
      token: rawToken,
      customer: {
        id: customer.id,
        fullName: customer.fullName,
        phone: customer.phone,
        phoneVerifiedAt: customer.phoneVerifiedAt,
      },
    });
  } catch (error) {
    console.error("[Customer Auth] verify-otp failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to verify OTP. Please try again.",
    });
  }
});

/**
 * GET /api/auth/customer/me
 * Returns authenticated customer profile and session info.
 */
router.get("/me", requireCustomerAuth, async (req: Request, res: Response) => {
  return res.status(200).json({
    success: true,
    data: {
      customer: req.customer,
      session: {
        id: req.customerSession?.id,
        expiresAt: req.customerSession?.expiresAt,
      },
    },
  });
});

/**
 * POST /api/auth/customer/logout
 * Revokes current customer session token.
 */
router.post(
  "/logout",
  requireCustomerAuth,
  async (req: Request, res: Response) => {
    try {
      if (req.customerSession?.id) {
        await prisma.customerSession.update({
          where: { id: req.customerSession.id },
          data: {
            revokedAt: new Date(),
          },
        });
      }

      // Clear the HTTP-only cookie on logout
      res.clearCookie("customer_session", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
      });

      return res.status(200).json({
        success: true,
        message: "Logged out successfully.",
      });
    } catch (error) {
      console.error("[Customer Auth] logout failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to log out.",
      });
    }
  }
);

export default router;
