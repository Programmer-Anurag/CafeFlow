import { Router, Request, Response } from "express";
import { prisma } from "../config/prisma.js";
import { requireCustomerAuth } from "../middleware/customer-auth.middleware.js";
import { upload } from "../middleware/upload.middleware.js";
import { storageService } from "../services/storage.service.js";
import {
  CUSTOMER_EDITABLE_REQUEST_STATUSES,
  DocumentServiceError,
  saveRequestDocument,
} from "../services/document.service.js";
import {
  RequestDocumentType,
  RequestStatus,
} from "../generated/prisma/enums.js";

const router = Router({ mergeParams: true });

// Require authentication for all customer document operations
router.use(requireCustomerAuth);

/**
 * POST /api/requests/:requestId/documents
 * Uploads a document file for a customer service request.
 */
router.post("/", upload.single("file"), async (req: Request, res: Response) => {
  try {
    const customer = req.customer!;
    const requestId = req.params.requestId as string;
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

    const serviceRequest = await prisma.serviceRequest.findFirst({
      where: {
        id: requestId,
        customerId: customer.id,
      },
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

    if (!CUSTOMER_EDITABLE_REQUEST_STATUSES.includes(serviceRequest.requestStatus)) {
      return res.status(400).json({
        success: false,
        message: `Documents cannot be uploaded in the current status (${serviceRequest.requestStatus}).`,
      });
    }

    const createdDoc = await saveRequestDocument({
      requestId,
      documentKey,
      file: req.file,
      documentRequirements: serviceRequest.serviceVersion.documentRequirements,
      documentType: RequestDocumentType.CUSTOMER_UPLOAD,
      notePrefix: "Customer",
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
    console.error("[Document API] Upload failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to upload document. Please try again.",
    });
  }
});

/**
 * GET /api/requests/:requestId/documents/:documentId/download
 * Streams the requested document to authorized customer.
 */
router.get(
  "/:documentId/download",
  async (req: Request, res: Response) => {
    try {
      const customer = req.customer!;
      const requestId = req.params.requestId as string;
      const documentId = req.params.documentId as string;

      const doc = await prisma.requestDocument.findFirst({
        where: {
          id: documentId,
          requestId,
          request: {
            customerId: customer.id,
          },
        },
        include: {
          request: {
            select: {
              requestStatus: true,
            },
          },
        },
      });

      if (!doc) {
        return res.status(404).json({
          success: false,
          message: "Document not found.",
        });
      }

      if (
        doc.documentType === RequestDocumentType.FINAL_DOCUMENT &&
        doc.request.requestStatus !== RequestStatus.COMPLETED
      ) {
        return res.status(403).json({
          success: false,
          message:
            "Final document will be available for download once your request is completed.",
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
      console.error("[Document API] Download failed:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to download document.",
      });
    }
  }
);

/**
 * DELETE /api/requests/:requestId/documents/:documentId
 * Deletes an uploaded document and removes it from disk.
 */
router.delete("/:documentId", async (req: Request, res: Response) => {
  try {
    const customer = req.customer!;
    const requestId = req.params.requestId as string;
    const documentId = req.params.documentId as string;

    const serviceRequest = await prisma.serviceRequest.findFirst({
      where: {
        id: requestId,
        customerId: customer.id,
      },
    });

    if (!serviceRequest) {
      return res.status(404).json({
        success: false,
        message: "Service request not found.",
      });
    }

    if (!CUSTOMER_EDITABLE_REQUEST_STATUSES.includes(serviceRequest.requestStatus)) {
      return res.status(400).json({
        success: false,
        message: `Documents cannot be removed in the current status (${serviceRequest.requestStatus}).`,
      });
    }

    const doc = await prisma.requestDocument.findFirst({
      where: {
        id: documentId,
        requestId,
        documentType: RequestDocumentType.CUSTOMER_UPLOAD,
      },
    });

    if (!doc) {
      return res.status(404).json({
        success: false,
        message: "Document not found.",
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.requestDocument.delete({
        where: { id: doc.id },
      });

      await tx.requestHistory.create({
        data: {
          requestId,
          eventType: "DOCUMENT_DELETED",
          oldState: {
            documentId: doc.id,
            documentName: doc.documentNameSnapshot,
            originalFilename: doc.originalFilename,
          },
          note: `Customer deleted document: ${doc.documentNameSnapshot}`,
        },
      });
    });

    await storageService.deleteFile(doc.privateStorageKey);

    return res.status(200).json({
      success: true,
      message: "Document deleted successfully.",
    });
  } catch (error) {
    console.error("[Document API] Delete failed:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to delete document.",
    });
  }
});

export default router;
