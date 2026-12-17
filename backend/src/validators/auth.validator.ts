import { z } from "zod";

export const sendOtpSchema = z.object({
  phone: z
    .string({ message: "Phone number is required." })
    .trim()
    .regex(/^[6-9]\d{9}$/, "Must be a valid 10-digit Indian mobile number."),
});

export const verifyOtpSchema = z.object({
  phone: z
    .string({ message: "Phone number is required." })
    .trim()
    .regex(/^[6-9]\d{9}$/, "Must be a valid 10-digit Indian mobile number."),
  otp: z
    .string({ message: "OTP is required." })
    .trim()
    .regex(/^\d{6}$/, "OTP must be a 6-digit code."),
  fullName: z
    .string({ message: "Full name is required." })
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(100, "Full name cannot exceed 100 characters."),
});

export type SendOtpInput = z.infer<typeof sendOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
