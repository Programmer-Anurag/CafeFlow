import { Router, Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { requireOwnerAuth } from "../middleware/owner-auth.middleware.js";
import { upload } from "../middleware/upload.middleware.js";
import { storageService } from "../services/storage.service.js";
import {
  DocumentServiceError,
  saveRequestDocument,
} from "../services/document.service.js";
import {
  createApplicationRecordSchema,
  listOwnerRequestsQuerySchema,
  physicalCollectionSchema,
  updateApplicationRecordSchema,
  updateRequestFieldsSchema,
  updateRequestStatusSchema,
  verifyDocumentSchema,
  walkInRequestSchema,
} from "../validators/owner.validator.js";
import { validateServiceFields } from "../validators/service-fields.validator.js";
import {
  ApplicationStatus,
  RequestDocumentType,
  RequestSource,
  RequestStatus,
  VerificationStatus,
} from "../generated/prisma/enums.js";
import { Prisma } from "../generated/prisma/client.js";

const router = Router();

// All owner request routes require owner authentication
router.use(requireOwnerAuth);

/**
 * Allowed request status transitions enforced on the owner dashboard.
 */
export const ALLOWED_REQUEST_STATUS_TRANSITIONS: Record<
  RequestStatus,
  RequestStatus[]
> = {
  [RequestStatus.DRAFT]: [RequestStatus.CREATED, RequestStatus.CANCELLED],
  [RequestStatus.CREATED]: [
    RequestStatus.UNDER_REVIEW,
    RequestStatus.CORRECTION_REQUIRED,
    RequestStatus.READY_FOR_APPLICATION,
    RequestStatus.CANCELLED,
  ],
  [RequestStatus.UNDER_REVIEW]: [
    RequestStatus.CORRECTION_REQUIRED,
    RequestStatus.READY_FOR_APPLICATION,
    RequestStatus.CANCELLED,
  ],
  [RequestStatus.CORRECTION_REQUIRED]: [
    RequestStatus.UNDER_REVIEW,
    RequestStatus.READY_FOR_APPLICATION,
    RequestStatus.CANCELLED,
  ],
  [RequestStatus.READY_FOR_APPLICATION]: [
    RequestStatus.UNDER_REVIEW,
    RequestStatus.CORRECTION_REQUIRED,
    RequestStatus.COMPLETED,
    RequestStatus.CANCELLED,
  ],
  [RequestStatus.COMPLETED]: [],
  [RequestStatus.CANCELLED]: [],
};

/**
 * GET /api/owner/requests
 * Lists all service requests with optional status, source, search, and pagination filters.
 */
router.get("/", async (req: Request, res: Response) => {
  try {
    const queryResult = listOwnerRequestsQuerySchema.safeParse(req.query);
    if (!queryResult.success) {
      return res.status(400).json({
        success: false,
        message: queryResult.error.issues[0]?.message || "Invalid query filters.",
        errors: queryResult.error.issues,
      });
    }

    const { status, source, search, page, limit } = queryResult.data;

    const where: Prisma.ServiceRequestWhereInput = {};
    if (status) where.requestStatus = status;
    if (source) where.source = source;
    if (search) {
      where.OR = [
        { id: { contains: search, mode: "insensitive" } },
        { customer: { fullName: { contains: search, mode: "insensitive" } } },
        { customer: { phone: { contains: search } } },
      ];
    }

    const skip = (page - 1) * limit;

    const [requests, total] = await Promise.all([
      prisma.serviceRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        select: {
          id: true,
          source: true,
          requestStatus: true,
          notes: true,
          createdAt: true,
          updatedAt: true,
          customer: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              email: true,
            },
          },
          serviceVersion: {
            select: {
              versionNumber: true,
              service: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  category: {
                    select: {
                      name: true,
                      slug: true,
                    },
                  },
                },
              },
            },
          },
          applicationRecords: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              id: true,
              portalName: true,
              applicationReferenceNumber: true,
              applicationStatus: true,
              submittedAt: true,
            },
          },
          _count: {
            select: {
              documents: true,
            },
          },
        },
      }),
      prisma.serviceRequest.count({ where }),
    ]);

    return res.status(200).json({
      success: true,
      count: requests.length,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      data: requests,
    });
  } catch (error) {
    console.error("[Owner Requests] List failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch service requests.",
    });
  }
});

/**
 * POST /api/owner/requests/walk-in
 * Creates a walk-in request on behalf of a customer (supports partial DRAFT mode).
 */
router.post("/walk-in", async (req: Request, res: Response) => {
  try {
    const parseResult = walkInRequestSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        message: parseResult.error.issues[0]?.message || "Invalid walk-in payload.",
        errors: parseResult.error.issues,
      });
    }

    const { customer: customerInput, serviceSlug, isDraft, fields, notes } =
      parseResult.data;
    const owner = req.user!;

    const service = await prisma.service.findFirst({
      where: {
        slug: serviceSlug,
        isActive: true,
        category: {
          is: { isActive: true },
        },
      },
      include: {
        versions: {
          where: { isPublished: true },
          orderBy: { versionNumber: "desc" },
          take: 1,
          include: {
            fields: {
              orderBy: { displayOrder: "asc" },
            },
            documentRequirements: true,
          },
        },
      },
    });

    if (!service || service.versions.length === 0) {
      return res.status(404).json({
        success: false,
        message: "The requested service is not currently available or active.",
      });
    }

    const activeVersion = service.versions[0]!;

    // Validate fields (partial mode allows saving DRAFT with missing required fields)
    const fieldValidation = validateServiceFields(activeVersion.fields, fields, {
      partial: isDraft,
    });

    if (!fieldValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: "Some form fields have invalid values.",
        errors: fieldValidation.errors,
      });
    }

    const sanitizedValues = fieldValidation.data || {};
    const initialStatus = isDraft ? RequestStatus.DRAFT : RequestStatus.CREATED;

    const createdRequest = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.upsert({
        where: {
          fullName_phone: {
            fullName: customerInput.fullName,
            phone: customerInput.phone,
          },
        },
        update: customerInput.email ? { email: customerInput.email } : {},
        create: {
          fullName: customerInput.fullName,
          phone: customerInput.phone,
          email: customerInput.email || null,
        },
      });

      const request = await tx.serviceRequest.create({
        data: {
          customerId: customer.id,
          serviceVersionId: activeVersion.id,
          source: RequestSource.WALK_IN,
          requestStatus: initialStatus,
          notes: notes || null,
        },
      });

      for (const field of activeVersion.fields) {
        const valueToSave = sanitizedValues[field.fieldKey] ?? null;

        await tx.requestFieldValue.create({
          data: {
            requestId: request.id,
            fieldKey: field.fieldKey,
            fieldLabelSnapshot: field.label,
            value: (valueToSave === undefined ? null : valueToSave) as object,
          },
        });
      }

      await tx.requestHistory.create({
        data: {
          requestId: request.id,
          actorUserId: owner.id,
          eventType: "REQUEST_CREATED",
          newState: {
            status: initialStatus,
            source: RequestSource.WALK_IN,
            serviceName: service.name,
            serviceSlug: service.slug,
            versionNumber: activeVersion.versionNumber,
          },
          note: isDraft
            ? "Walk-in draft request created by owner."
            : "Walk-in request created by owner.",
        },
      });

      return request;
    });

    const fullRequest = await prisma.serviceRequest.findUnique({
      where: { id: createdRequest.id },
      include: {
        customer: true,
        serviceVersion: {
          include: {
            service: {
              select: { id: true, name: true, slug: true },
            },
            documentRequirements: true,
          },
        },
        fieldValues: {
          select: {
            fieldKey: true,
            fieldLabelSnapshot: true,
            value: true,
          },
        },
      },
    });

    return res.status(201).json({
      success: true,
      message: isDraft
        ? "Walk-in draft request created successfully."
        : "Walk-in service request created successfully.",
      data: fullRequest,
    });
  } catch (error) {
    console.error("[Owner Requests] Walk-in create failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create walk-in service request.",
    });
  }
});

/**
 * GET /api/owner/requests/:id
 * Returns full details of a request for owner review.
 */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const request = await prisma.serviceRequest.findUnique({
      where: { id },
      include: {
        customer: true,
        serviceVersion: {
          include: {
            service: {
              select: {
                id: true,
                name: true,
                slug: true,
                description: true,
                category: {
                  select: { name: true, slug: true },
                },
              },
            },
            fields: {
              orderBy: { displayOrder: "asc" },
            },
            documentRequirements: true,
          },
        },
        fieldValues: {
          select: {
            fieldKey: true,
            fieldLabelSnapshot: true,
            value: true,
          },
        },
        documents: {
          orderBy: { uploadedAt: "desc" },
        },
        applicationRecords: {
          orderBy: { createdAt: "desc" },
          include: {
            createdByUser: {
              select: { id: true, name: true, email: true },
            },
          },
        },
        history: {
          orderBy: { createdAt: "desc" },
          include: {
            actorUser: {
              select: { id: true, name: true, email: true },
            },
          },
        },
      },
    });

    if (!request) {
      return res.status(404).json({
        success: false,
        message: "Service request not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: request,
    });
  } catch (error) {
    console.error("[Owner Requests] Get by id failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve service request details.",
    });
  }
});

/**
 * PATCH /api/owner/requests/:id/fields
 * Updates form field values (useful for completing WALK_IN drafts or corrections).
 */
router.patch("/:id/fields", async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const owner = req.user!;

    const parseResult = updateRequestFieldsSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        message: parseResult.error.issues[0]?.message || "Invalid payload.",
        errors: parseResult.error.issues,
      });
    }

    const { fields, submit, notes } = parseResult.data;

    const existingRequest = await prisma.serviceRequest.findUnique({
      where: { id },
      include: {
        serviceVersion: {
          include: {
            fields: { orderBy: { displayOrder: "asc" } },
          },
        },
        fieldValues: true,
      },
    });

    if (!existingRequest) {
      return res.status(404).json({
        success: false,
        message: "Service request not found.",
      });
    }

    if (
      existingRequest.requestStatus === RequestStatus.COMPLETED ||
      existingRequest.requestStatus === RequestStatus.CANCELLED
    ) {
      return res.status(400).json({
        success: false,
        message: `Cannot edit fields for a ${existingRequest.requestStatus} request.`,
      });
    }

    // Merge existing saved values with incoming updates so partial edits preserve prior fields
    const mergedFields: Record<string, unknown> = {};
    for (const fv of existingRequest.fieldValues) {
      if (fv.value !== null && fv.value !== undefined) {
        mergedFields[fv.fieldKey] = fv.value;
      }
    }
    for (const [k, v] of Object.entries(fields)) {
      mergedFields[k] = v;
    }

    const remainDraft = !submit && existingRequest.requestStatus === RequestStatus.DRAFT;
    const validation = validateServiceFields(
      existingRequest.serviceVersion.fields,
      mergedFields,
      { partial: remainDraft }
    );

    if (!validation.isValid) {
      return res.status(400).json({
        success: false,
        message: "Some form fields are missing or invalid.",
        errors: validation.errors,
      });
    }

    const sanitizedValues = validation.data || {};
    const willPromoteFromDraft =
      submit && existingRequest.requestStatus === RequestStatus.DRAFT;
    const nextStatus = willPromoteFromDraft
      ? RequestStatus.CREATED
      : existingRequest.requestStatus;

    const updated = await prisma.$transaction(async (tx) => {
      for (const field of existingRequest.serviceVersion.fields) {
        const valueToSave = sanitizedValues[field.fieldKey] ?? null;
        await tx.requestFieldValue.upsert({
          where: {
            requestId_fieldKey: {
              requestId: id,
              fieldKey: field.fieldKey,
            },
          },
          update: {
            fieldLabelSnapshot: field.label,
            value: (valueToSave === undefined ? null : valueToSave) as object,
          },
          create: {
            requestId: id,
            fieldKey: field.fieldKey,
            fieldLabelSnapshot: field.label,
            value: (valueToSave === undefined ? null : valueToSave) as object,
          },
        });
      }

      const reqUpdate = await tx.serviceRequest.update({
        where: { id },
        data: {
          requestStatus: nextStatus,
          ...(notes !== undefined ? { notes } : {}),
        },
        include: {
          fieldValues: {
            select: {
              fieldKey: true,
              fieldLabelSnapshot: true,
              value: true,
            },
          },
        },
      });

      await tx.requestHistory.create({
        data: {
          requestId: id,
          actorUserId: owner.id,
          eventType: willPromoteFromDraft ? "DRAFT_SUBMITTED" : "FIELDS_UPDATED",
          oldState: { status: existingRequest.requestStatus },
          newState: { status: nextStatus },
          note: willPromoteFromDraft
            ? "Draft completed and submitted by owner."
            : "Request form fields updated by owner.",
        },
      });

      return reqUpdate;
    });

    return res.status(200).json({
      success: true,
      message: willPromoteFromDraft
        ? "Draft completed and submitted."
        : "Request fields updated successfully.",
      data: updated,
    });
  } catch (error) {
    console.error("[Owner Requests] Update fields failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update request fields.",
    });
  }
});

/**
 * POST /api/owner/requests/:id/documents
 * Allows the owner to upload a customer document (e.g., scanned at the cafe for walk-ins).
 */
router.post(
  "/:id/documents",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      const requestId = req.params.id as string;
      const owner = req.user!;
      const { documentKey } = req.body;

      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "File is required. Please attach a file.",
        });
      }

      if (
        !documentKey ||
        typeof documentKey !== "string" ||
        documentKey.trim() === ""
      ) {
        return res.status(400).json({
          success: false,
          message: "documentKey is required.",
        });
      }

      const serviceRequest = await prisma.serviceRequest.findUnique({
        where: { id: requestId },
        include: {
          serviceVersion: {
            include: {
              documentRequirements: true,
            },
          },
        },
      });

      if (!serviceRequest) {
        return res.status(404).json({
          success: false,
          message: "Service request not found.",
        });
      }

      const createdDoc = await saveRequestDocument({
        requestId,
        documentKey,
        file: req.file,
        documentRequirements: serviceRequest.serviceVersion.documentRequirements,
        documentType: RequestDocumentType.CUSTOMER_UPLOAD,
        actorUserId: owner.id,
        notePrefix: "Owner",
      });

      return res.status(201).json({
        success: true,
        message: "Document uploaded successfully.",
        data: createdDoc,
      });
    } catch (error) {
      if (error instanceof DocumentServiceError) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message,
        });
      }
      console.error("[Owner Requests] Document upload failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to upload document.",
      });
    }
  }
);

/**
 * GET /api/owner/requests/:id/documents/:documentId/download
 * Streams any document attached to a request for owner review.
 */
router.get(
  "/:id/documents/:documentId/download",
  async (req: Request, res: Response) => {
    try {
      const requestId = req.params.id as string;
      const documentId = req.params.documentId as string;

      const doc = await prisma.requestDocument.findFirst({
        where: {
          id: documentId,
          requestId,
        },
      });

      if (!doc) {
        return res.status(404).json({
          success: false,
          message: "Document not found.",
        });
      }

      if (!storageService.fileExists(doc.privateStorageKey)) {
        return res.status(404).json({
          success: false,
          message: "Document file not found on storage.",
        });
      }

      const filePath = storageService.getFilePath(doc.privateStorageKey);
      res.setHeader("Content-Type", doc.mimeType);
      return res.download(filePath, doc.originalFilename);
    } catch (error) {
      console.error("[Owner Requests] Document download failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to download document.",
      });
    }
  }
);

/**
 * PATCH /api/owner/requests/:id/documents/:documentId/verify
 * Marks a customer document as VERIFIED or REJECTED (with rejectionReason).
 */
router.patch(
  "/:id/documents/:documentId/verify",
  async (req: Request, res: Response) => {
    try {
      const requestId = req.params.id as string;
      const documentId = req.params.documentId as string;
      const owner = req.user!;

      const parseResult = verifyDocumentSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({
          success: false,
          message:
            parseResult.error.issues[0]?.message ||
            "Invalid verification payload.",
          errors: parseResult.error.issues,
        });
      }

      const { status, rejectionReason } = parseResult.data;

      const doc = await prisma.requestDocument.findFirst({
        where: {
          id: documentId,
          requestId,
        },
      });

      if (!doc) {
        return res.status(404).json({
          success: false,
          message: "Document not found for this request.",
        });
      }

      const nextStatus =
        status === "VERIFIED"
          ? VerificationStatus.VERIFIED
          : VerificationStatus.REJECTED;
      const nextRejectionReason =
        nextStatus === VerificationStatus.REJECTED
          ? rejectionReason!.trim()
          : null;

      const updatedDoc = await prisma.$transaction(async (tx) => {
        const updated = await tx.requestDocument.update({
          where: { id: doc.id },
          data: {
            verificationStatus: nextStatus,
            rejectionReason: nextRejectionReason,
          },
        });

        await tx.requestHistory.create({
          data: {
            requestId,
            actorUserId: owner.id,
            eventType:
              nextStatus === VerificationStatus.VERIFIED
                ? "DOCUMENT_VERIFIED"
                : "DOCUMENT_REJECTED",
            oldState: {
              documentId: doc.id,
              verificationStatus: doc.verificationStatus,
              rejectionReason: doc.rejectionReason,
            },
            newState: {
              documentId: doc.id,
              verificationStatus: nextStatus,
              rejectionReason: nextRejectionReason,
            },
            note:
              nextStatus === VerificationStatus.VERIFIED
                ? `Document verified by owner: ${doc.documentNameSnapshot}`
                : `Document rejected by owner (${doc.documentNameSnapshot}): ${nextRejectionReason}`,
          },
        });

        return updated;
      });

      return res.status(200).json({
        success: true,
        message: `Document marked as ${nextStatus}.`,
        data: updatedDoc,
      });
    } catch (error) {
      console.error("[Owner Requests] Document verify failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to verify document.",
      });
    }
  }
);

/**
 * PATCH /api/owner/requests/:id/status
 * Updates the cafe-side request status and logs the transition in RequestHistory atomically.
 */
router.patch("/:id/status", async (req: Request, res: Response) => {
  try {
    const requestId = req.params.id as string;
    const owner = req.user!;

    const parseResult = updateRequestStatusSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        success: false,
        message: parseResult.error.issues[0]?.message || "Invalid status payload.",
        errors: parseResult.error.issues,
      });
    }

    const { status: nextStatus, note } = parseResult.data;

    const existing = await prisma.serviceRequest.findUnique({
      where: { id: requestId },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Service request not found.",
      });
    }

    if (existing.requestStatus === nextStatus) {
      return res.status(400).json({
        success: false,
        message: `Request is already in status ${nextStatus}.`,
      });
    }

    const allowedNext =
      ALLOWED_REQUEST_STATUS_TRANSITIONS[existing.requestStatus] || [];

    if (!allowedNext.includes(nextStatus)) {
      return res.status(400).json({
        success: false,
        message: `Cannot transition request status from ${existing.requestStatus} to ${nextStatus}.`,
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updatedReq = await tx.serviceRequest.update({
        where: { id: requestId },
        data: {
          requestStatus: nextStatus,
        },
      });

      await tx.requestHistory.create({
        data: {
          requestId,
          actorUserId: owner.id,
          eventType: "STATUS_CHANGED",
          oldState: {
            requestStatus: existing.requestStatus,
          },
          newState: {
            requestStatus: nextStatus,
          },
          note:
            note ||
            `Status changed from ${existing.requestStatus} to ${nextStatus} by owner.`,
        },
      });

      return updatedReq;
    });

    return res.status(200).json({
      success: true,
      message: `Request status updated to ${nextStatus}.`,
      data: updated,
    });
  } catch (error) {
    console.error("[Owner Requests] Status update failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update request status.",
    });
  }
});

/**
 * POST /api/owner/requests/:id/applications
 * Logs a new government portal application attempt for this request.
 */
router.post("/:id/applications", async (req: Request, res: Response) => {
  try {
    const requestId = req.params.id as string;
    const owner = req.user!;

    const parsed = createApplicationRecordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message:
          parsed.error.issues[0]?.message ||
          "Invalid application record payload.",
        errors: parsed.error.issues,
      });
    }

    const {
      portalName,
      applicationReferenceNumber,
      applicationStatus,
      submittedAt,
      remarks,
    } = parsed.data;

    const serviceRequest = await prisma.serviceRequest.findUnique({
      where: { id: requestId },
    });

    if (!serviceRequest) {
      return res.status(404).json({
        success: false,
        message: "Service request not found.",
      });
    }

    if (
      serviceRequest.requestStatus === RequestStatus.DRAFT ||
      serviceRequest.requestStatus === RequestStatus.CANCELLED
    ) {
      return res.status(400).json({
        success: false,
        message: `Cannot log a government application while request is ${serviceRequest.requestStatus}.`,
      });
    }

    const parsedSubmittedAt = submittedAt
      ? new Date(submittedAt)
      : applicationStatus !== ApplicationStatus.NOT_SUBMITTED
        ? new Date()
        : null;

    const record = await prisma.$transaction(async (tx) => {
      const created = await tx.applicationRecord.create({
        data: {
          requestId,
          portalName,
          applicationReferenceNumber: applicationReferenceNumber || null,
          applicationStatus,
          submittedAt: parsedSubmittedAt,
          remarks: remarks || null,
          createdByUserId: owner.id,
        },
        include: {
          createdByUser: {
            select: { id: true, name: true, email: true },
          },
        },
      });

      await tx.requestHistory.create({
        data: {
          requestId,
          actorUserId: owner.id,
          eventType: "APPLICATION_RECORD_CREATED",
          newState: {
            applicationId: created.id,
            portalName: created.portalName,
            applicationReferenceNumber: created.applicationReferenceNumber,
            applicationStatus: created.applicationStatus,
          },
          note: `Logged application on ${created.portalName}${
            created.applicationReferenceNumber
              ? ` (Ref: ${created.applicationReferenceNumber})`
              : ""
          } — ${created.applicationStatus}`,
        },
      });

      return created;
    });

    return res.status(201).json({
      success: true,
      message: "Government application record created.",
      data: record,
    });
  } catch (error) {
    console.error("[Owner Requests] Create application record failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to log government application record.",
    });
  }
});

/**
 * PATCH /api/owner/requests/:id/applications/:applicationId
 * Updates an existing government application attempt's status, ref number, or remarks.
 */
router.patch(
  "/:id/applications/:applicationId",
  async (req: Request, res: Response) => {
    try {
      const requestId = req.params.id as string;
      const applicationId = req.params.applicationId as string;
      const owner = req.user!;

      const parsed = updateApplicationRecordSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message:
            parsed.error.issues[0]?.message ||
            "Invalid application update payload.",
          errors: parsed.error.issues,
        });
      }

      const existing = await prisma.applicationRecord.findFirst({
        where: { id: applicationId, requestId },
      });

      if (!existing) {
        return res.status(404).json({
          success: false,
          message: "Application record not found for this request.",
        });
      }

      const data = parsed.data;
      const nextStatus = data.applicationStatus ?? existing.applicationStatus;
      const nextSubmittedAt =
        data.submittedAt !== undefined
          ? new Date(data.submittedAt)
          : existing.submittedAt ||
            (nextStatus !== ApplicationStatus.NOT_SUBMITTED ? new Date() : null);

      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.applicationRecord.update({
          where: { id: existing.id },
          data: {
            ...(data.portalName !== undefined
              ? { portalName: data.portalName }
              : {}),
            ...(data.applicationReferenceNumber !== undefined
              ? {
                  applicationReferenceNumber:
                    data.applicationReferenceNumber || null,
                }
              : {}),
            ...(data.applicationStatus !== undefined
              ? { applicationStatus: data.applicationStatus }
              : {}),
            submittedAt: nextSubmittedAt,
            ...(data.remarks !== undefined
              ? { remarks: data.remarks || null }
              : {}),
          },
          include: {
            createdByUser: {
              select: { id: true, name: true, email: true },
            },
          },
        });

        await tx.requestHistory.create({
          data: {
            requestId,
            actorUserId: owner.id,
            eventType: "APPLICATION_STATUS_UPDATED",
            oldState: {
              applicationId: existing.id,
              applicationStatus: existing.applicationStatus,
              applicationReferenceNumber: existing.applicationReferenceNumber,
            },
            newState: {
              applicationId: record.id,
              applicationStatus: record.applicationStatus,
              applicationReferenceNumber: record.applicationReferenceNumber,
            },
            note: `Updated ${record.portalName} status to ${record.applicationStatus}${
              record.applicationReferenceNumber
                ? ` (Ref: ${record.applicationReferenceNumber})`
                : ""
            }`,
          },
        });

        return record;
      });

      return res.status(200).json({
        success: true,
        message: "Application record updated.",
        data: updated,
      });
    } catch (error) {
      console.error("[Owner Requests] Update application record failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to update application record.",
      });
    }
  }
);

/**
 * POST /api/owner/requests/:id/final-documents
 * Uploads a final approved certificate/document into private storage.
 */
router.post(
  "/:id/final-documents",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      const requestId = req.params.id as string;
      const owner = req.user!;
      const documentName =
        typeof req.body.documentName === "string" &&
        req.body.documentName.trim().length > 0
          ? req.body.documentName.trim()
          : "Final Approved Certificate";

      if (!req.file) {
        return res.status(400).json({
          success: false,
          message: "Final document file is required.",
        });
      }

      const allowedFinalMimes = ["application/pdf", "image/jpeg", "image/png"];
      if (!allowedFinalMimes.includes(req.file.mimetype.toLowerCase())) {
        return res.status(400).json({
          success: false,
          message: `Unsupported file type "${req.file.mimetype}". Allowed: PDF, JPG, or PNG.`,
        });
      }

      const serviceRequest = await prisma.serviceRequest.findUnique({
        where: { id: requestId },
        include: {
          applicationRecords: true,
        },
      });

      if (!serviceRequest) {
        return res.status(404).json({
          success: false,
          message: "Service request not found.",
        });
      }

      if (
        serviceRequest.requestStatus === RequestStatus.DRAFT ||
        serviceRequest.requestStatus === RequestStatus.CANCELLED
      ) {
        return res.status(400).json({
          success: false,
          message: `Cannot upload final document when request is ${serviceRequest.requestStatus}.`,
        });
      }

      const finalDoc = await saveRequestDocument({
        requestId,
        documentKey: "final_document",
        documentName,
        file: req.file,
        documentRequirements: [],
        documentType: RequestDocumentType.FINAL_DOCUMENT,
        actorUserId: owner.id,
        notePrefix: "Owner",
      });

      const shouldMarkCompleted =
        req.body.markCompleted === true || req.body.markCompleted === "true";

      if (
        shouldMarkCompleted &&
        serviceRequest.requestStatus !== RequestStatus.COMPLETED
      ) {
        await prisma.$transaction(async (tx) => {
          await tx.serviceRequest.update({
            where: { id: requestId },
            data: { requestStatus: RequestStatus.COMPLETED },
          });

          await tx.requestHistory.create({
            data: {
              requestId,
              actorUserId: owner.id,
              eventType: "STATUS_CHANGED",
              oldState: { requestStatus: serviceRequest.requestStatus },
              newState: { requestStatus: RequestStatus.COMPLETED },
              note: "Request marked COMPLETED with final document ready for delivery.",
            },
          });
        });
      }

      return res.status(201).json({
        success: true,
        message: "Final document uploaded successfully.",
        data: finalDoc,
      });
    } catch (error) {
      if (error instanceof DocumentServiceError) {
        return res.status(error.statusCode).json({
          success: false,
          message: error.message,
        });
      }
      console.error("[Owner Requests] Final document upload failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to upload final document.",
      });
    }
  }
);

/**
 * POST /api/owner/requests/:id/physical-collection
 * Records physical handover/collection of final documents at the cyber cafe counter.
 */
router.post(
  "/:id/physical-collection",
  async (req: Request, res: Response) => {
    try {
      const requestId = req.params.id as string;
      const owner = req.user!;

      const parsed = physicalCollectionSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || "Invalid payload.",
        });
      }

      const serviceRequest = await prisma.serviceRequest.findUnique({
        where: { id: requestId },
      });

      if (!serviceRequest) {
        return res.status(404).json({
          success: false,
          message: "Service request not found.",
        });
      }

      const historyEntry = await prisma.requestHistory.create({
        data: {
          requestId,
          actorUserId: owner.id,
          eventType: "FINAL_DOCUMENT_COLLECTED",
          newState: {
            physicallyCollected: true,
            collectedAt: new Date().toISOString(),
          },
          note:
            parsed.data.note ||
            "Physical document copy collected by customer from the cyber cafe.",
        },
      });

      return res.status(201).json({
        success: true,
        message: "Physical collection recorded.",
        data: historyEntry,
      });
    } catch (error) {
      console.error("[Owner Requests] Physical collection failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to record physical collection.",
      });
    }
  }
);

export default router;
