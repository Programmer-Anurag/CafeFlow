import { z } from "zod";
import { FieldType } from "../generated/prisma/enums.js";

/**
 * Converts a human label into a URL-safe slug or snake_case identifier key.
 */
export function toSafeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function toSafeKey(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const KEY_REGEX = /^[a-z][a-z0-9_]{0,63}$/;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const createCategorySchema = z.object({
  name: z
    .string({ message: "Category name is required." })
    .trim()
    .min(2, "Category name must be at least 2 characters.")
    .max(80, "Category name cannot exceed 80 characters."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(SLUG_REGEX, "Slug must contain lowercase letters, numbers, and hyphens only.")
    .optional(),
});

const validationRulesSchema = z
  .object({
    minLength: z.number().int().min(0).optional(),
    maxLength: z.number().int().min(1).optional(),
    pattern: z.string().max(250).optional(),
    patternMessage: z.string().max(200).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    minDate: z.string().optional(),
    maxDate: z.string().optional(),
  })
  .optional()
  .nullable();

const optionItemSchema = z.union([
  z.string().trim().min(1, "Option cannot be empty."),
  z.object({
    label: z.string().trim().min(1, "Option label cannot be empty."),
    value: z.string().trim().min(1, "Option value cannot be empty."),
  }),
]);

export const serviceFieldInputSchema = z
  .object({
    fieldKey: z
      .string({ message: "Field key is required." })
      .trim()
      .toLowerCase()
      .regex(
        KEY_REGEX,
        "Field key must start with a letter and use lowercase letters, numbers, or underscores."
      ),
    label: z
      .string({ message: "Field label is required." })
      .trim()
      .min(1, "Field label is required.")
      .max(150, "Field label cannot exceed 150 characters."),
    fieldType: z.nativeEnum(FieldType, {
      message: "Invalid field type.",
    }),
    isRequired: z.boolean().default(true),
    options: z.array(optionItemSchema).optional().nullable(),
    validationRules: validationRulesSchema,
    displayOrder: z.number().int().min(0).default(0),
  })
  .superRefine((field, ctx) => {
    if (
      (field.fieldType === FieldType.SELECT ||
        field.fieldType === FieldType.RADIO) &&
      (!field.options || field.options.length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["options"],
        message: `${field.label}: SELECT and RADIO fields require at least one option.`,
      });
    }
  });

export const documentRequirementInputSchema = z.object({
  documentKey: z
    .string({ message: "Document key is required." })
    .trim()
    .toLowerCase()
    .regex(
      KEY_REGEX,
      "Document key must start with a letter and use lowercase letters, numbers, or underscores."
    ),
  label: z
    .string({ message: "Document label is required." })
    .trim()
    .min(1, "Document label is required.")
    .max(150, "Document label cannot exceed 150 characters."),
  description: z
    .string()
    .trim()
    .max(300, "Description cannot exceed 300 characters.")
    .optional()
    .nullable(),
  isRequired: z.boolean().default(true),
  allowedMimeTypes: z
    .array(z.string().trim().min(1))
    .min(1, "Select at least one allowed file type."),
  maxSizeBytes: z
    .number()
    .int()
    .min(1024, "Maximum file size must be at least 1 KB.")
    .max(10 * 1024 * 1024, "Maximum file size cannot exceed 10 MB.")
    .default(2 * 1024 * 1024),
  maxFileCount: z.number().int().min(1).max(10).default(1),
});

function validateUniqueKeys(
  fields: Array<{ fieldKey: string }>,
  documents: Array<{ documentKey: string }>,
  ctx: z.RefinementCtx
) {
  const seenFields = new Set<string>();
  fields.forEach((f, idx) => {
    if (seenFields.has(f.fieldKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fields", idx, "fieldKey"],
        message: `Duplicate field key "${f.fieldKey}". Each field must have a unique key.`,
      });
    }
    seenFields.add(f.fieldKey);
  });

  const seenDocs = new Set<string>();
  documents.forEach((d, idx) => {
    if (seenDocs.has(d.documentKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["documentRequirements", idx, "documentKey"],
        message: `Duplicate document key "${d.documentKey}". Each document must have a unique key.`,
      });
    }
    seenDocs.add(d.documentKey);
  });
}

export const createOwnerServiceSchema = z
  .object({
    name: z
      .string({ message: "Service name is required." })
      .trim()
      .min(2, "Service name must be at least 2 characters.")
      .max(150, "Service name cannot exceed 150 characters."),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(SLUG_REGEX, "Slug must contain lowercase letters, numbers, and hyphens only.")
      .optional(),
    categoryId: z
      .string({ message: "Category is required." })
      .uuid("Invalid category ID."),
    description: z
      .string()
      .trim()
      .max(500, "Description cannot exceed 500 characters.")
      .optional()
      .nullable(),
    isActive: z.boolean().default(true),
    notes: z
      .string()
      .trim()
      .max(500, "Notes cannot exceed 500 characters.")
      .optional()
      .nullable(),
    isPublished: z.boolean().default(true),
    fields: z
      .array(serviceFieldInputSchema)
      .min(1, "Add at least one form field for this service."),
    documentRequirements: z
      .array(documentRequirementInputSchema)
      .default([]),
  })
  .superRefine((data, ctx) => {
    validateUniqueKeys(data.fields, data.documentRequirements, ctx);
  });

export const createServiceVersionSchema = z
  .object({
    notes: z
      .string()
      .trim()
      .max(500, "Notes cannot exceed 500 characters.")
      .optional()
      .nullable(),
    isPublished: z.boolean().default(true),
    fields: z
      .array(serviceFieldInputSchema)
      .min(1, "Add at least one form field for this service version."),
    documentRequirements: z
      .array(documentRequirementInputSchema)
      .default([]),
  })
  .superRefine((data, ctx) => {
    validateUniqueKeys(data.fields, data.documentRequirements, ctx);
  });

export const toggleServiceStatusSchema = z.object({
  isActive: z.boolean({ message: "isActive boolean is required." }),
});
