import { z } from "zod";
import {
  ApplicationStatus,
  RequestSource,
  RequestStatus,
} from "../generated/prisma/enums.js";

export const ownerLoginSchema = z.object({
  email: z
    .string({ message: "Email is required." })
    .trim()
    .toLowerCase()
    .email("Please enter a valid email address."),
  password: z
    .string({ message: "Password is required." })
    .min(1, "Password is required."),
});

export const listOwnerRequestsQuerySchema = z.object({
  status: z.nativeEnum(RequestStatus).optional(),
  source: z.nativeEnum(RequestSource).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const walkInRequestSchema = z.object({
  customer: z.object({
    fullName: z
      .string({ message: "Customer full name is required." })
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(100, "Full name cannot exceed 100 characters."),
    phone: z
      .string({ message: "Customer phone number is required." })
      .trim()
      .regex(/^[6-9]\d{9}$/, "Must be a valid 10-digit Indian mobile number."),
    email: z
      .preprocess(
        (val) => (val === "" || val === null ? undefined : val),
        z.string().trim().email("Must be a valid email address.").optional()
      ),
  }),
  serviceSlug: z
    .string({ message: "Service slug is required." })
    .trim()
    .min(1, "Service slug is required."),
  isDraft: z.boolean().default(false),
  fields: z.record(z.string(), z.unknown()).default({}),
  notes: z
    .string()
    .trim()
    .max(500, "Notes cannot exceed 500 characters.")
    .optional(),
});

export const updateRequestFieldsSchema = z.object({
  fields: z.record(z.string(), z.unknown()).default({}),
  submit: z.boolean().default(false),
  notes: z
    .string()
    .trim()
    .max(500, "Notes cannot exceed 500 characters.")
    .optional(),
});

export const verifyDocumentSchema = z
  .object({
    status: z.enum(["VERIFIED", "REJECTED"], {
      message: "Verification status must be VERIFIED or REJECTED.",
    }),
    rejectionReason: z
      .string()
      .trim()
      .max(500, "Rejection reason cannot exceed 500 characters.")
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.status === "REJECTED" &&
      (!data.rejectionReason || data.rejectionReason.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rejectionReason"],
        message:
          "A rejection reason (at least 3 characters) is required when rejecting a document.",
      });
    }
  });

export const updateRequestStatusSchema = z.object({
  status: z.nativeEnum(RequestStatus, {
    message: "Invalid request status.",
  }),
  note: z
    .string()
    .trim()
    .max(500, "Note cannot exceed 500 characters.")
    .optional(),
});

const optionalDateString = z.preprocess(
  (val) => (val === "" || val === null ? undefined : val),
  z
    .string()
    .trim()
    .refine((val) => !isNaN(Date.parse(val)), {
      message: "Submitted date must be a valid date.",
    })
    .optional()
);

export const createApplicationRecordSchema = z.object({
  portalName: z
    .string({ message: "Portal name is required." })
    .trim()
    .min(2, "Portal name must be at least 2 characters.")
    .max(150, "Portal name cannot exceed 150 characters."),
  applicationReferenceNumber: z
    .string()
    .trim()
    .max(100, "Reference number cannot exceed 100 characters.")
    .optional()
    .nullable(),
  applicationStatus: z
    .nativeEnum(ApplicationStatus, {
      message: "Invalid application status.",
    })
    .default(ApplicationStatus.SUBMITTED),
  submittedAt: optionalDateString,
  remarks: z
    .string()
    .trim()
    .max(500, "Remarks cannot exceed 500 characters.")
    .optional()
    .nullable(),
});

export const updateApplicationRecordSchema = z.object({
  portalName: z
    .string()
    .trim()
    .min(2, "Portal name must be at least 2 characters.")
    .max(150, "Portal name cannot exceed 150 characters.")
    .optional(),
  applicationReferenceNumber: z
    .string()
    .trim()
    .max(100, "Reference number cannot exceed 100 characters.")
    .optional()
    .nullable(),
  applicationStatus: z
    .nativeEnum(ApplicationStatus, {
      message: "Invalid application status.",
    })
    .optional(),
  submittedAt: optionalDateString,
  remarks: z
    .string()
    .trim()
    .max(500, "Remarks cannot exceed 500 characters.")
    .optional()
    .nullable(),
});

export const physicalCollectionSchema = z.object({
  note: z
    .string()
    .trim()
    .max(500, "Note cannot exceed 500 characters.")
    .optional(),
});

export type OwnerLoginInput = z.infer<typeof ownerLoginSchema>;
export type WalkInRequestInput = z.infer<typeof walkInRequestSchema>;
export type UpdateRequestFieldsInput = z.infer<typeof updateRequestFieldsSchema>;
export type VerifyDocumentInput = z.infer<typeof verifyDocumentSchema>;
export type UpdateRequestStatusInput = z.infer<typeof updateRequestStatusSchema>;
export type CreateApplicationRecordInput = z.infer<
  typeof createApplicationRecordSchema
>;
export type UpdateApplicationRecordInput = z.infer<
  typeof updateApplicationRecordSchema
>;
