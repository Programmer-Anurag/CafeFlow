import crypto from "node:crypto";
import { UserRole } from "../generated/prisma/enums.js";

/**
 * Generates a cryptographically secure random token string.
 */
export function generateRandomToken(bytes: number = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

/**
 * Creates a deterministic SHA-256 hash of a token for unique database index lookups.
 */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Generates a 6-digit numeric OTP string.
 */
export function generateNumericOtp(digits: number = 6): string {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return Math.floor(min + Math.random() * (max - min + 1)).toString();
}

export interface OwnerTokenPayload {
  sub: string;
  role: UserRole;
  iat: number;
  exp: number;
}

const DEV_JWT_FALLBACK_SECRET = "cybercafe-dev-owner-jwt-secret-change-in-prod";

function getOwnerJwtSecret(): string {
  const envSecret = process.env.OWNER_JWT_SECRET;
  if (envSecret && envSecret.trim().length >= 16) {
    return envSecret.trim();
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("OWNER_JWT_SECRET must be configured in production.");
  }
  return DEV_JWT_FALLBACK_SECRET;
}

function base64UrlEncode(data: string | Buffer): string {
  return Buffer.from(data)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str: string): string {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const padLength = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLength), "base64").toString("utf8");
}

/**
 * Signs an HMAC-SHA256 JWT token for an authenticated owner.
 */
export function signOwnerToken(
  userId: string,
  role: UserRole,
  expiresInSeconds: number = 7 * 24 * 60 * 60
): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload: OwnerTokenPayload = {
    sub: userId,
    role,
    iat: nowSeconds,
    exp: nowSeconds + expiresInSeconds,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${header}.${encodedPayload}`;

  const signature = crypto
    .createHmac("sha256", getOwnerJwtSecret())
    .update(signingInput)
    .digest();

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

/**
 * Verifies an owner JWT token signature and expiration. Returns payload or null.
 */
export function verifyOwnerToken(token: string): OwnerTokenPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    if (!encodedHeader || !encodedPayload || !encodedSignature) return null;

    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const expectedSig = base64UrlEncode(
      crypto
        .createHmac("sha256", getOwnerJwtSecret())
        .update(signingInput)
        .digest()
    );

    const sigBuf = Buffer.from(encodedSignature, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");

    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return null;
    }

    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as OwnerTokenPayload;
    if (!parsed.sub || !parsed.exp) return null;

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSeconds) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}
