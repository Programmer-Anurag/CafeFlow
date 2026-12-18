import path from "node:path";
import type { Response } from "express";
import { prisma } from "../config/prisma.js";
import { storageService } from "./storage.service.js";
import {
  RequestDocumentType,
  RequestStatus,
  VerificationStatus,
} from "../generated/prisma/enums.js";
import { DocumentRequirement } from "../generated/prisma/client.js";

export class DocumentServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface UploadableFileInput {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface UploadRequestDocumentParams {
  requestId: string;
  documentKey: string;
  documentName?: string;
  file: UploadableFileInput;
  documentRequirements: DocumentRequirement[];
  documentType?: RequestDocumentType;
  actorUserId?: string;
  notePrefix?: string;
}

/**
 * Validates a file against matching DocumentRequirement, stores it in private storage,
 * and inserts RequestDocument + RequestHistory atomically.
 */
export async function saveRequestDocument({
  requestId,
  documentKey,
  documentName,
  file,
  documentRequirements,
  documentType = RequestDocumentType.CUSTOMER_UPLOAD,
  actorUserId,
  notePrefix = "Customer",
}: UploadRequestDocumentParams) {
  const trimmedKey = documentKey.trim();
  const matchingRequirement = documentRequirements.find(
    (docReq) => docReq.documentKey === trimmedKey
  );

  if (matchingRequirement && documentType === RequestDocumentType.CUSTOMER_UPLOAD) {
    const allowedMimes = matchingRequirement.allowedMimeTypes.map((m) =>
      m.toLowerCase()
    );

    if (
      allowedMimes.length > 0 &&
      !allowedMimes.includes(file.mimetype.toLowerCase())
    ) {
      throw new DocumentServiceError(
        `Invalid file type "${file.mimetype}". Allowed types: ${matchingRequirement.allowedMimeTypes.join(", ")}.`,
        400
      );
    }

    if (
      matchingRequirement.maxSizeBytes &&
      file.size > matchingRequirement.maxSizeBytes
    ) {
      const maxKb = Math.round(matchingRequirement.maxSizeBytes / 1024);
      const actualKb = Math.round(file.size / 1024);
      throw new DocumentServiceError(
        `File size (${actualKb} KB) exceeds the maximum allowed limit of ${maxKb} KB.`,
        400
      );
    }

    const existingCount = await prisma.requestDocument.count({
      where: {
        requestId,
        documentRequirementId: matchingRequirement.id,
        documentType: RequestDocumentType.CUSTOMER_UPLOAD,
      },
    });

    if (existingCount >= matchingRequirement.maxFileCount) {
      throw new DocumentServiceError(
        `Maximum file limit (${matchingRequirement.maxFileCount}) reached for ${matchingRequirement.label}. Please remove existing file first.`,
        400
      );
    }
  }

  const { privateStorageKey } = await storageService.saveBuffer(
    requestId,
    file.originalname,
    file.buffer,
    file.mimetype
  );

  try {
    return await prisma.$transaction(async (tx) => {
      const doc = await tx.requestDocument.create({
        data: {
          requestId,
          documentRequirementId: matchingRequirement?.id || null,
          documentType,
          documentNameSnapshot:
            documentName?.trim() ||
            matchingRequirement?.label ||
            file.originalname,
          privateStorageKey,
          originalFilename: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          verificationStatus:
            documentType === RequestDocumentType.FINAL_DOCUMENT
              ? VerificationStatus.VERIFIED
              : VerificationStatus.PENDING,
        },
      });

      await tx.requestHistory.create({
        data: {
          requestId,
          actorUserId: actorUserId || null,
          eventType:
            documentType === RequestDocumentType.FINAL_DOCUMENT
              ? "FINAL_DOCUMENT_UPLOADED"
              : "DOCUMENT_UPLOADED",
          newState: {
            documentId: doc.id,
            documentType: doc.documentType,
            documentKey: matchingRequirement?.documentKey || trimmedKey,
            documentName: doc.documentNameSnapshot,
            originalFilename: doc.originalFilename,
            sizeBytes: doc.sizeBytes,
          },
          note: `${notePrefix} uploaded document: ${doc.documentNameSnapshot}`,
        },
      });

      return doc;
    });
  } catch (error) {
    // Clean up orphaned disk file if DB transaction failed
    await storageService.deleteFile(privateStorageKey);
    throw error;
  }
}

export async function sendStoredDocument(
  res: Response,
  doc: {
    privateStorageKey: string;
    mimeType: string;
    originalFilename: string;
  }
) {
  const fileBuffer = await storageService.readBuffer(doc.privateStorageKey);
  if (!fileBuffer) {
    return res.status(404).json({
      success: false,
      message: "Document file not found on storage.",
    });
  }

  const safeFilename = path
    .basename(doc.originalFilename || "document")
    .replace(/["\r\n]/g, "_");
  const encodedFilename = encodeURIComponent(safeFilename);

  res.setHeader("Content-Type", doc.mimeType || "application/octet-stream");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodedFilename}`
  );
  res.setHeader("Content-Length", fileBuffer.length);
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).send(fileBuffer);
}

export const CUSTOMER_EDITABLE_REQUEST_STATUSES: RequestStatus[] = [
  RequestStatus.DRAFT,
  RequestStatus.CREATED,
  RequestStatus.CORRECTION_REQUIRED,
];
