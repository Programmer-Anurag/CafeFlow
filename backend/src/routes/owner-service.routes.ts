import { Router, Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { requireOwnerAuth } from "../middleware/owner-auth.middleware.js";
import {
  createCategorySchema,
  createOwnerServiceSchema,
  createServiceVersionSchema,
  toSafeSlug,
  toggleServiceStatusSchema,
} from "../validators/owner-service.validator.js";
import { Prisma } from "../generated/prisma/client.js";

const router = Router();

router.use(requireOwnerAuth);

/**
 * GET /api/owner/services/categories
 * Lists all service categories (active and inactive).
 */
router.get("/categories", async (_req: Request, res: Response) => {
  try {
    const categories = await prisma.serviceCategory.findMany({
      orderBy: { name: "asc" },
      include: {
        _count: {
          select: { services: true },
        },
      },
    });

    return res.status(200).json({
      success: true,
      count: categories.length,
      data: categories,
    });
  } catch (error) {
    console.error("[Owner Services] List categories failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load service categories.",
    });
  }
});

/**
 * POST /api/owner/services/categories
 * Creates a new service category.
 */
router.post("/categories", async (req: Request, res: Response) => {
  try {
    const parsed = createCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid category payload.",
        errors: parsed.error.issues,
      });
    }

    const { name } = parsed.data;
    const slug = parsed.data.slug || toSafeSlug(name);

    if (!slug) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid URL slug for this category.",
      });
    }

    const existing = await prisma.serviceCategory.findFirst({
      where: {
        OR: [
          { name: { equals: name, mode: "insensitive" } },
          { slug },
        ],
      },
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: `Category "${existing.name}" (slug "${existing.slug}") already exists.`,
      });
    }

    const category = await prisma.serviceCategory.create({
      data: {
        name,
        slug,
        isActive: true,
      },
    });

    return res.status(201).json({
      success: true,
      message: "Category created successfully.",
      data: category,
    });
  } catch (error) {
    console.error("[Owner Services] Create category failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create service category.",
    });
  }
});

/**
 * GET /api/owner/services
 * Lists all services (including inactive ones) with their versions, fields, and documents.
 */
router.get("/", async (_req: Request, res: Response) => {
  try {
    const services = await prisma.service.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        category: {
          select: { id: true, name: true, slug: true, isActive: true },
        },
        versions: {
          orderBy: { versionNumber: "desc" },
          include: {
            fields: {
              orderBy: { displayOrder: "asc" },
            },
            documentRequirements: {
              orderBy: { label: "asc" },
            },
            _count: {
              select: { requests: true },
            },
          },
        },
      },
    });

    return res.status(200).json({
      success: true,
      count: services.length,
      data: services,
    });
  } catch (error) {
    console.error("[Owner Services] List services failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load services.",
    });
  }
});

/**
 * GET /api/owner/services/:serviceId
 * Returns full details and version history of a single service.
 */
router.get("/:serviceId", async (req: Request, res: Response) => {
  try {
    const serviceId = req.params.serviceId as string;

    const service = await prisma.service.findUnique({
      where: { id: serviceId },
      include: {
        category: {
          select: { id: true, name: true, slug: true, isActive: true },
        },
        versions: {
          orderBy: { versionNumber: "desc" },
          include: {
            fields: {
              orderBy: { displayOrder: "asc" },
            },
            documentRequirements: {
              orderBy: { label: "asc" },
            },
            _count: {
              select: { requests: true },
            },
          },
        },
      },
    });

    if (!service) {
      return res.status(404).json({
        success: false,
        message: "Service not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: service,
    });
  } catch (error) {
    console.error("[Owner Services] Get service failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch service.",
    });
  }
});

/**
 * POST /api/owner/services
 * Creates a new service along with Version 1's dynamic fields and document requirements.
 */
router.post("/", async (req: Request, res: Response) => {
  try {
    const parsed = createOwnerServiceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid service configuration.",
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const {
      name,
      categoryId,
      description,
      isActive,
      notes,
      isPublished,
      fields,
      documentRequirements,
    } = parsed.data;
    const owner = req.user!;

    const slug = parsed.data.slug || toSafeSlug(name);
    if (!slug) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid URL slug (e.g., domicile-certificate).",
      });
    }

    const [category, existingSlug] = await Promise.all([
      prisma.serviceCategory.findUnique({ where: { id: categoryId } }),
      prisma.service.findUnique({ where: { slug } }),
    ]);

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Selected service category does not exist.",
      });
    }

    if (existingSlug) {
      return res.status(409).json({
        success: false,
        message: `A service with slug "${slug}" already exists.`,
      });
    }

    const createdService = await prisma.$transaction(async (tx) => {
      const service = await tx.service.create({
        data: {
          name,
          slug,
          categoryId,
          description: description || null,
          isActive,
        },
      });

      const version = await tx.serviceVersion.create({
        data: {
          serviceId: service.id,
          versionNumber: 1,
          isPublished,
          notes: notes || null,
          createdByUserId: owner.id,
        },
      });

      for (let i = 0; i < fields.length; i++) {
        const f = fields[i]!;
        await tx.serviceField.create({
          data: {
            serviceVersionId: version.id,
            fieldKey: f.fieldKey,
            label: f.label,
            fieldType: f.fieldType,
            isRequired: f.isRequired,
            options:
              f.options !== undefined && f.options !== null
                ? (f.options as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            validationRules:
              f.validationRules !== undefined && f.validationRules !== null
                ? (f.validationRules as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            displayOrder: f.displayOrder ?? i + 1,
          },
        });
      }

      for (const doc of documentRequirements) {
        await tx.documentRequirement.create({
          data: {
            serviceVersionId: version.id,
            documentKey: doc.documentKey,
            label: doc.label,
            description: doc.description || null,
            isRequired: doc.isRequired,
            allowedMimeTypes: doc.allowedMimeTypes.map((m) => m.toLowerCase()),
            maxSizeBytes: doc.maxSizeBytes,
            maxFileCount: doc.maxFileCount,
          },
        });
      }

      return tx.service.findUnique({
        where: { id: service.id },
        include: {
          category: { select: { id: true, name: true, slug: true } },
          versions: {
            orderBy: { versionNumber: "desc" },
            include: {
              fields: { orderBy: { displayOrder: "asc" } },
              documentRequirements: true,
            },
          },
        },
      });
    });

    return res.status(201).json({
      success: true,
      message: "Service created successfully.",
      data: createdService,
    });
  } catch (error) {
    console.error("[Owner Services] Create service failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create service.",
    });
  }
});

/**
 * PATCH /api/owner/services/:serviceId/status
 * Activates or deactivates a service.
 */
router.patch("/:serviceId/status", async (req: Request, res: Response) => {
  try {
    const serviceId = req.params.serviceId as string;
    const parsed = toggleServiceStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid status payload.",
      });
    }

    const existing = await prisma.service.findUnique({
      where: { id: serviceId },
    });

    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Service not found.",
      });
    }

    const updated = await prisma.service.update({
      where: { id: serviceId },
      data: { isActive: parsed.data.isActive },
    });

    return res.status(200).json({
      success: true,
      message: updated.isActive
        ? "Service activated."
        : "Service deactivated.",
      data: updated,
    });
  } catch (error) {
    console.error("[Owner Services] Toggle status failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to update service status.",
    });
  }
});

/**
 * POST /api/owner/services/:serviceId/versions
 * Creates a new version of an existing service.
 * When isPublished is true, unpublishes previous versions in the same transaction
 * so existing customer requests remain bound to their original version.
 */
router.post("/:serviceId/versions", async (req: Request, res: Response) => {
  try {
    const serviceId = req.params.serviceId as string;
    const owner = req.user!;

    const parsed = createServiceVersionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: parsed.error.issues[0]?.message || "Invalid version configuration.",
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const { notes, isPublished, fields, documentRequirements } = parsed.data;

    const service = await prisma.service.findUnique({
      where: { id: serviceId },
      include: {
        versions: {
          orderBy: { versionNumber: "desc" },
          take: 1,
        },
      },
    });

    if (!service) {
      return res.status(404).json({
        success: false,
        message: "Service not found.",
      });
    }

    const nextVersionNumber = (service.versions[0]?.versionNumber || 0) + 1;

    const newVersion = await prisma.$transaction(async (tx) => {
      if (isPublished) {
        await tx.serviceVersion.updateMany({
          where: { serviceId, isPublished: true },
          data: { isPublished: false },
        });
      }

      const version = await tx.serviceVersion.create({
        data: {
          serviceId,
          versionNumber: nextVersionNumber,
          isPublished,
          notes: notes || null,
          createdByUserId: owner.id,
        },
      });

      for (let i = 0; i < fields.length; i++) {
        const f = fields[i]!;
        await tx.serviceField.create({
          data: {
            serviceVersionId: version.id,
            fieldKey: f.fieldKey,
            label: f.label,
            fieldType: f.fieldType,
            isRequired: f.isRequired,
            options:
              f.options !== undefined && f.options !== null
                ? (f.options as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            validationRules:
              f.validationRules !== undefined && f.validationRules !== null
                ? (f.validationRules as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            displayOrder: f.displayOrder ?? i + 1,
          },
        });
      }

      for (const doc of documentRequirements) {
        await tx.documentRequirement.create({
          data: {
            serviceVersionId: version.id,
            documentKey: doc.documentKey,
            label: doc.label,
            description: doc.description || null,
            isRequired: doc.isRequired,
            allowedMimeTypes: doc.allowedMimeTypes.map((m) => m.toLowerCase()),
            maxSizeBytes: doc.maxSizeBytes,
            maxFileCount: doc.maxFileCount,
          },
        });
      }

      return tx.serviceVersion.findUnique({
        where: { id: version.id },
        include: {
          fields: { orderBy: { displayOrder: "asc" } },
          documentRequirements: true,
        },
      });
    });

    return res.status(201).json({
      success: true,
      message: `Service version ${nextVersionNumber} created successfully.`,
      data: newVersion,
    });
  } catch (error) {
    console.error("[Owner Services] Create version failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to create service version.",
    });
  }
});

export default router;
