import {
  sendOtpSchema,
  verifyOtpSchema,
} from "../auth.validator.js";
import {
  generateNumericOtp,
  generateRandomToken,
  hashToken,
} from "../../utils/token.js";
import { hashPassword, comparePassword } from "../../utils/password.js";

async function testCustomerAuth() {
  console.log("=== Testing Customer Auth Validators & Utilities ===");

  // 1. Test Send OTP Schema
  const validSend = sendOtpSchema.safeParse({ phone: "9876543210" });
  console.log("Send OTP (Valid phone 9876543210):", validSend.success ? "PASS" : "FAIL");

  const invalidSend = sendOtpSchema.safeParse({ phone: "12345" });
  console.log("Send OTP (Invalid phone 12345):", !invalidSend.success ? "PASS" : "FAIL");

  // 2. Test Verify OTP Schema
  const validVerify = verifyOtpSchema.safeParse({
    phone: "9876543210",
    otp: "123456",
    fullName: "Ramesh Sharma",
  });
  console.log("Verify OTP (Valid payload):", validVerify.success ? "PASS" : "FAIL");

  const invalidVerify = verifyOtpSchema.safeParse({
    phone: "9876543210",
    otp: "abc",
    fullName: "A",
  });
  console.log("Verify OTP (Invalid otp & short name):", !invalidVerify.success ? "PASS" : "FAIL");
  if (!invalidVerify.success) {
    console.log("Expected validation issues caught:", invalidVerify.error.issues.length);
  }

  // 3. Test OTP generation & hashing
  const otp = generateNumericOtp(6);
  console.log(`Generated OTP: ${otp} (length: ${otp.length})`);
  const isNumeric6 = /^\d{6}$/.test(otp);
  console.log("OTP is 6-digit numeric:", isNumeric6 ? "PASS" : "FAIL");

  const hashedOtp = await hashPassword(otp);
  const matchSuccess = await comparePassword(otp, hashedOtp);
  const matchFailure = await comparePassword("000000", hashedOtp);
  console.log("OTP Hash match positive:", matchSuccess ? "PASS" : "FAIL");
  console.log("OTP Hash match negative:", !matchFailure ? "PASS" : "FAIL");

  // 4. Test Token generation & SHA-256 hashing
  const rawToken = generateRandomToken(32);
  const tokenHash1 = hashToken(rawToken);
  const tokenHash2 = hashToken(rawToken);
  console.log("Token generation length (64 hex chars for 32 bytes):", rawToken.length === 64 ? "PASS" : "FAIL");
  console.log("Deterministic SHA-256 hash match:", tokenHash1 === tokenHash2 ? "PASS" : "FAIL");
}

testCustomerAuth().catch(console.error);
