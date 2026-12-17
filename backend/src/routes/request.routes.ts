import { Router, Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { requireCustomerAuth } from "../middleware/customer-auth.middleware.js";
import { createRequestSchema } from "../validators/request.validator.js";
import { validateServiceFields } from "../validators/service-fields.validator.js";
import {
  RequestSource,
  RequestStatus,
} from "../generated/prisma/enums.js";
import documentRoutes from "./document.routes.js";

const router = Router();

// Protect all customer request routes
router.use(requireCustomerAuth);

// Nested document operations for requests
router.use("/:requestId/documents", documentRoutes);


/**
 * POST /api/requests
 * Submits a new online service request for the authenticated customer.
 */
router.post("/", async (req: Request, res: Response) => {
  try {
    // 1. Validate top-level payload structure
    const bodyResult = createRequestSchema.safeParse(req.body);
    if (!bodyResult.success) {
      return res.status(400).json({
        success: false,
        message: bodyResult.error.issues[0]?.message || "Invalid request payload.",
        errors: bodyResult.error.issues,
      });
    }

    const { serviceSlug, fields, notes } = bodyResult.data;
    const customer = req.customer!;

    // 2. Lookup the active service and its latest published version
    const service = await prisma.service.findFirst({
      where: {
        slug: serviceSlug,
        isActive: true,
        category: {
          is: {
            isActive: true,
          },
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

    // 3. Validate dynamic fields against the published version configuration
    const fieldValidation = validateServiceFields(activeVersion.fields, fields);
    if (!fieldValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: "Some required form fields are missing or invalid.",
        errors: fieldValidation.errors,
      });
    }

    const sanitizedValues = fieldValidation.data || {};

    // 4. Create request, field value snapshots, and history audit in a single transaction
    const newRequest = await prisma.$transaction(async (tx) => {
      // Create the main ServiceRequest record
      const createdRequest = await tx.serviceRequest.create({
        data: {
          customerId: customer.id,
          serviceVersionId: activeVersion.id,
          source: RequestSource.ONLINE,
          requestStatus: RequestStatus.CREATED,
          notes: notes || null,
        },
      });

      // Insert snapshot values for each configured field
      for (const field of activeVersion.fields) {
        const valueToSave = sanitizedValues[field.fieldKey] ?? null;

        await tx.requestFieldValue.create({
          data: {
            requestId: createdRequest.id,
            fieldKey: field.fieldKey,
            fieldLabelSnapshot: field.label,
            value: (valueToSave === undefined ? null : valueToSave) as object,
          },
        });
      }

      // Record initial history event in the audit trail
      await tx.requestHistory.create({
        data: {
          requestId: createdRequest.id,
          eventType: "REQUEST_CREATED",
          newState: {
            status: RequestStatus.CREATED,
            source: RequestSource.ONLINE,
            serviceName: service.name,
            serviceSlug: service.slug,
            versionNumber: activeVersion.versionNumber,
          },
          note: "Service request submitted online by customer.",
        },
      });

      return createdRequest;
    });

    // 5. Fetch full created request details with relationships for the response
    const fullRequest = await prisma.serviceRequest.findUnique({
      where: { id: newRequest.id },
      include: {
        serviceVersion: {
          include: {
            service: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
            documentRequirements: {
              select: {
                documentKey: true,
                label: true,
                description: true,
                isRequired: true,
                allowedMimeTypes: true,
                maxSizeBytes: true,
                maxFileCount: true,
              },
            },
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
      message: "Service request created successfully.",
      data: fullRequest,
    });
  } catch (error) {
    console.error("[Request API] Create request failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to submit service request. Please try again.",
    });
  }
});

/**
 * GET /api/requests
 * Returns all service requests submitted by the logged-in customer.
 */
router.get("/", async (req: Request, res: Response) => {
  try {
    const customer = req.customer!;

    const requests = await prisma.serviceRequest.findMany({
      where: {
        customerId: customer.id,
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        source: true,
        requestStatus: true,
        notes: true,
        createdAt: true,
        updatedAt: true,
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
        documents: {
          select: {
            id: true,
            documentNameSnapshot: true,
            documentType: true,
            verificationStatus: true,
          },
        },
      },
    });

    return res.status(200).json({
      success: true,
      count: requests.length,
      data: requests,
    });
  } catch (error) {
    console.error("[Request API] List requests failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve service requests.",
    });
  }
});

/**
 * GET /api/requests/:id
 * Returns complete details, field values, documents, application records, and history for a specific request.
 */
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const customer = req.customer!;
    const id = req.params.id as string;

    const request = await prisma.serviceRequest.findFirst({
      where: {
        id,
        customerId: customer.id,
      },
      include: {
        serviceVersion: {
          include: {
            service: {
              select: {
                id: true,
                name: true,
                slug: true,
                description: true,
                category: {
                  select: {
                    name: true,
                    slug: true,
                  },
                },
              },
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
          select: {
            id: true,
            documentRequirementId: true,
            documentType: true,
            documentNameSnapshot: true,
            originalFilename: true,
            mimeType: true,
            sizeBytes: true,
            verificationStatus: true,
            rejectionReason: true,
            uploadedAt: true,
          },
        },
        applicationRecords: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            portalName: true,
            applicationReferenceNumber: true,
            applicationStatus: true,
            submittedAt: true,
            remarks: true,
            createdAt: true,
          },
        },
        history: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            eventType: true,
            oldState: true,
            newState: true,
            note: true,
            createdAt: true,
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
    console.error("[Request API] Get request by id failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve service request.",
    });
  }
});

export default router;
