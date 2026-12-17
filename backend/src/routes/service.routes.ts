import { Router } from "express";
import { prisma } from "../config/prisma.js";

const router = Router();

router.get("/", async (_req, res) => {
  try {
    const services = await prisma.service.findMany({
      where: {
        isActive: true,
        category: {
          is: {
            isActive: true,
          },
        },
        versions: {
          some: {
            isPublished: true,
          },
        },
      },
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

        versions: {
          where: {
            isPublished: true,
          },
          orderBy: {
            versionNumber: "desc",
          },
          select: {
            id: true,
            versionNumber: true,

            fields: {
              orderBy: {
                displayOrder: "asc",
              },
              select: {
                fieldKey: true,
                label: true,
                fieldType: true,
                isRequired: true,
                options: true,
                validationRules: true,
                displayOrder: true,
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
      },
      orderBy: {
        name: "asc",
      },
    });

    return res.status(200).json({
      success: true,
      count: services.length,
      data: services,
    });
  } catch (error) {
    console.error("Failed to fetch services:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch services.",
    });
  }
});


router.get("/:slug",async(req,res)=>{
    try {
        const {slug}=req.params;

     const service = await prisma.service.findFirst({
      where: {
        slug,
        isActive: true,
        category: {
          is: {
            isActive: true,
          },
        },
      },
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

        versions: {
          where: {
            isPublished: true,
          },
          orderBy: {
            versionNumber: "desc",
          },
          select: {
            id: true,
            versionNumber: true,

            fields: {
              orderBy: {
                displayOrder: "asc",
              },
              select: {
                fieldKey: true,
                label: true,
                fieldType: true,
                isRequired: true,
                options: true,
                validationRules: true,
                displayOrder: true,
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
      },
    });

    if (!service || service.versions.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Service not found.",
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        id: service.id,
        name: service.name,
        slug: service.slug,
        description: service.description,
        category: service.category,
        version: service.versions[0],
      },
    });

    } catch (error) {
     console.error("Failed to fetch service:", error);
        
      return res.status(500).json({
      success: false,
      message: "Unable to fetch service.",
      });
        
    }

})

export default router;
