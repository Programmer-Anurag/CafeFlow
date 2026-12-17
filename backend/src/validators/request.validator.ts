import { z } from "zod";

/**
 * Validates the initial payload structure when submitting a service request.
 * The detailed dynamic fields inside `fields` are validated by `validateServiceFields`.
 */
export const createRequestSchema = z.object({
  serviceSlug: z
    .string({ message: "Service slug is required." })
    .trim()
    .min(1, "Service slug is required."),
  fields: z.record(z.string(), z.unknown()).default({}),
  notes: z
    .string()
    .trim()
    .max(500, "Notes cannot exceed 500 characters.")
    .optional(),
});

export type CreateRequestInput = z.infer<typeof createRequestSchema>;
