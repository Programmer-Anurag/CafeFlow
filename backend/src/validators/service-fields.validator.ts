import { z } from "zod";
import { FieldType } from "../generated/prisma/enums.js";

export interface FieldValidationRules {
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  patternMessage?: string;
  min?: number;
  max?: number;
  minDate?: string;
  maxDate?: string;
}

export interface SelectOptionItem {
  label: string;
  value: string;
}

export type SelectOptions = string[] | SelectOptionItem[];

export interface ServiceFieldDefinition {
  fieldKey: string;
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  options?: unknown;
  validationRules?: unknown;
  displayOrder?: number;
}

export interface DocumentRequirementDefinition {
  documentKey: string;
  label: string;
  isRequired: boolean;
  allowedMimeTypes: string[];
  maxSizeBytes: number;
  maxFileCount?: number;
}

export interface UploadedFileMetadata {
  documentKey: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface ValidationErrorDetail {
  field: string;
  message: string;
}

export interface DynamicValidationResult<T = Record<string, unknown>> {
  isValid: boolean;
  errors: ValidationErrorDetail[];
  data?: T;
}

/**
 * Extracts allowed string values from field options (supporting string[] or {label, value}[]).
 */
export function extractAllowedOptionValues(options: unknown): string[] {
  if (!Array.isArray(options)) return [];

  return options
    .map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object" && "value" in item) {
        return String((item as { value: unknown }).value);
      }
      return null;
    })
    .filter((val): val is string => val !== null);
}

export interface ValidateServiceFieldsOptions {
  /**
   * When true (e.g., for WALK_IN drafts), missing required fields are allowed,
   * while any provided field values are still validated against their type and rules.
   */
  partial?: boolean;
}

/**
 * Constructs a Zod schema for a single ServiceField definition.
 */
export function buildFieldZodSchema(
  field: ServiceFieldDefinition,
  options: ValidateServiceFieldsOptions = {}
): z.ZodTypeAny {
  const isRequired = options.partial ? false : field.isRequired;
  const rules = (field.validationRules || {}) as FieldValidationRules;
  let baseSchema: z.ZodTypeAny;

  switch (field.fieldType) {
    case FieldType.TEXT:
    case FieldType.TEXTAREA: {
      let s = z.string({
        message: `${field.label} must be text.`,
      }).trim();

      if (isRequired) {
        s = s.min(1, `${field.label} is required.`);
      }

      if (rules.minLength !== undefined) {
        s = s.min(
          rules.minLength,
          `${field.label} must be at least ${rules.minLength} characters.`
        );
      }

      if (rules.maxLength !== undefined) {
        s = s.max(
          rules.maxLength,
          `${field.label} cannot exceed ${rules.maxLength} characters.`
        );
      }

      if (rules.pattern) {
        try {
          const regex = new RegExp(rules.pattern);
          s = s.regex(
            regex,
            rules.patternMessage || `${field.label} format is invalid.`
          );
        } catch {
          // Ignore invalid regex configuration
        }
      }

      baseSchema = s;
      break;
    }

    case FieldType.NUMBER: {
      let s = z.coerce.number({
        message: `${field.label} must be a valid number.`,
      });

      if (rules.min !== undefined) {
        s = s.min(
          rules.min,
          `${field.label} cannot be less than ${rules.min}.`
        );
      }

      if (rules.max !== undefined) {
        s = s.max(
          rules.max,
          `${field.label} cannot exceed ${rules.max}.`
        );
      }

      baseSchema = s;
      break;
    }

    case FieldType.PHONE: {
      let s = z.string({
        message: `${field.label} must be a string.`,
      }).trim();

      if (isRequired) {
        s = s.min(1, `${field.label} is required.`);
      }

      s = s.regex(
        /^[6-9]\d{9}$/,
        `${field.label} must be a valid 10-digit mobile number.`
      );

      baseSchema = s;
      break;
    }

    case FieldType.EMAIL: {
      let s = z.string({
        message: `${field.label} must be a string.`,
      }).trim();

      if (isRequired) {
        s = s.min(1, `${field.label} is required.`);
      }

      s = s.email(`${field.label} must be a valid email address.`);
      baseSchema = s;
      break;
    }

    case FieldType.DATE: {
      let s = z.string({
        message: `${field.label} must be a date string.`,
      }).trim();

      if (isRequired) {
        s = s.min(1, `${field.label} is required.`);
      }

      s = s.refine((val) => !isNaN(Date.parse(val)), {
        message: `${field.label} must be a valid date.`,
      });

      if (rules.minDate) {
        const minDate = new Date(rules.minDate);
        if (!isNaN(minDate.getTime())) {
          s = s.refine((val) => new Date(val) >= minDate, {
            message: `${field.label} cannot be earlier than ${rules.minDate}.`,
          });
        }
      }

      if (rules.maxDate) {
        const maxDate = new Date(rules.maxDate);
        if (!isNaN(maxDate.getTime())) {
          s = s.refine((val) => new Date(val) <= maxDate, {
            message: `${field.label} cannot be later than ${rules.maxDate}.`,
          });
        }
      }

      baseSchema = s;
      break;
    }

    case FieldType.SELECT:
    case FieldType.RADIO: {
      const allowed = extractAllowedOptionValues(field.options);
      let s = z.string({
        message: `${field.label} must be a selection.`,
      }).trim();

      if (isRequired) {
        s = s.min(1, `${field.label} is required.`);
      }

      if (allowed.length > 0) {
        s = s.refine((val) => allowed.includes(val), {
          message: `${field.label} contains an invalid selection.`,
        });
      }

      baseSchema = s;
      break;
    }

    case FieldType.CHECKBOX: {
      const coercedCheckbox = z.preprocess((val) => {
        if (val === "true" || val === 1 || val === "1") return true;
        if (val === "false" || val === 0 || val === "0") return false;
        return val;
      }, z.union([z.boolean(), z.array(z.string())], {
        message: `${field.label} is required.`,
      }));

      if (isRequired) {
        baseSchema = coercedCheckbox.refine(
          (val) => {
            if (typeof val === "boolean") return val === true;
            if (Array.isArray(val)) return val.length > 0;
            return false;
          },
          {
            message: `${field.label} is required.`,
          }
        );
      } else {
        baseSchema = coercedCheckbox;
      }
      break;
    }

    default:
      baseSchema = z.unknown();
      break;
  }

  // Handle optional vs required:
  if (!isRequired) {
    return z.preprocess(
      (val) => (val === "" || val === null ? undefined : val),
      baseSchema.optional().nullable()
    );
  }

  return z.preprocess(
    (val) => (val === "" ? undefined : val),
    baseSchema
  );
}

/**
 * Builds a dynamic Zod schema object from a collection of ServiceField definitions.
 */
export function buildDynamicServiceSchema(
  fields: ServiceFieldDefinition[],
  options: ValidateServiceFieldsOptions = {}
): z.ZodObject<Record<string, z.ZodTypeAny>> {
  const shape: Record<string, z.ZodTypeAny> = {};

  for (const field of fields) {
    shape[field.fieldKey] = buildFieldZodSchema(field, options);
  }

  return z.object(shape);
}

/**
 * Validates dynamic field values using the generated Zod schema.
 */
export function validateServiceFields(
  fields: ServiceFieldDefinition[],
  submittedValues: unknown = {},
  options: ValidateServiceFieldsOptions = {}
): DynamicValidationResult {
  const schema = buildDynamicServiceSchema(fields, options);
  const result = schema.safeParse(submittedValues);

  if (!result.success) {
    const errors: ValidationErrorDetail[] = result.error.issues.map((issue) => ({
      field: issue.path.join(".") || "form",
      message: issue.message,
    }));

    return {
      isValid: false,
      errors,
    };
  }

  return {
    isValid: true,
    errors: [],
    data: result.data as Record<string, unknown>,
  };
}

/**
 * Zod schema for individual uploaded file metadata.
 */
export const uploadedFileMetadataSchema = z.object({
  documentKey: z.string().min(1, "documentKey is required"),
  originalFilename: z.string().min(1, "originalFilename is required"),
  mimeType: z.string().min(1, "mimeType is required"),
  sizeBytes: z.number().int().nonnegative("sizeBytes must be non-negative"),
});

/**
 * Validates uploaded files against document requirements using Zod schemas.
 */
export function validateDocumentUploads(
  requirements: DocumentRequirementDefinition[],
  uploadedFiles: UploadedFileMetadata[] = []
): DynamicValidationResult<UploadedFileMetadata[]> {
  const errors: ValidationErrorDetail[] = [];

  // 1. Validate structure of uploaded files using Zod
  const arrayCheck = z.array(uploadedFileMetadataSchema).safeParse(uploadedFiles);
  if (!arrayCheck.success) {
    return {
      isValid: false,
      errors: arrayCheck.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    };
  }

  // 2. Group uploaded files by documentKey
  const filesByKey = new Map<string, UploadedFileMetadata[]>();
  for (const file of uploadedFiles) {
    const list = filesByKey.get(file.documentKey) || [];
    list.push(file);
    filesByKey.set(file.documentKey, list);
  }

  // 3. Validate against each requirement
  for (const req of requirements) {
    const files = filesByKey.get(req.documentKey) || [];

    if (req.isRequired && files.length === 0) {
      errors.push({
        field: req.documentKey,
        message: `${req.label} is required.`,
      });
      continue;
    }

    const maxFiles = req.maxFileCount || 1;
    if (files.length > maxFiles) {
      errors.push({
        field: req.documentKey,
        message: `${req.label} allows at most ${maxFiles} file(s), received ${files.length}.`,
      });
    }

    for (const file of files) {
      if (
        req.allowedMimeTypes.length > 0 &&
        !req.allowedMimeTypes.includes(file.mimeType.toLowerCase())
      ) {
        errors.push({
          field: req.documentKey,
          message: `${file.originalFilename} has unsupported file type "${file.mimeType}". Allowed: ${req.allowedMimeTypes.join(", ")}.`,
        });
      }

      if (req.maxSizeBytes && file.sizeBytes > req.maxSizeBytes) {
        const maxKb = Math.round(req.maxSizeBytes / 1024);
        const actualKb = Math.round(file.sizeBytes / 1024);
        errors.push({
          field: req.documentKey,
          message: `${file.originalFilename} exceeds maximum size limit of ${maxKb} KB (file size is ${actualKb} KB).`,
        });
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    data: uploadedFiles,
  };
}
