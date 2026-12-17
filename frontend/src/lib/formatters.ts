import type {
  ApplicationStatus,
  DocumentRequirement,
  RequestDocument,
  RequestStatus,
} from "@/types";

const MIME_FRIENDLY_MAP: Record<string, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "JPG Photo",
  "image/jpg": "JPG Photo",
  "image/png": "PNG Photo",
  "image/webp": "WebP Image",
};

/**
 * Converts technical MIME types like ["application/pdf", "image/jpeg", "image/png"]
 * into citizen-friendly wording like "PDF, JPG Photo, or PNG Photo".
 */
export function formatAllowedFileTypes(mimeTypes: string[]): string {
  if (!mimeTypes || mimeTypes.length === 0) return "PDF or Photo";
  const labels = Array.from(
    new Set(
      mimeTypes.map(
        (m) =>
          MIME_FRIENDLY_MAP[m.toLowerCase()] ||
          m.split("/")[1]?.toUpperCase() ||
          m
      )
    )
  );
  if (labels.length === 1) return labels[0]!;
  if (labels.length === 2) return `${labels[0]} or ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")}, or ${labels[labels.length - 1]}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}

export function formatIndianDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatIndianDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function shortRequestRef(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}

export const REQUEST_STATUS_EXPLANATION: Record<
  RequestStatus,
  { title: string; summary: string; nextAction: string }
> = {
  DRAFT: {
    title: "Saved as Draft",
    summary: "Your application details are saved as a draft.",
    nextAction: "Please complete all required fields to submit your request.",
  },
  CREATED: {
    title: "Request Received",
    summary: "Your form has been received by the cyber cafe.",
    nextAction:
      "Make sure all required documents are uploaded. Our operator will review them shortly.",
  },
  UNDER_REVIEW: {
    title: "Under Review by Cafe Operator",
    summary: "Our operator is checking your application details and documents.",
    nextAction: "No action needed right now. We will update you soon.",
  },
  CORRECTION_REQUIRED: {
    title: "Action Needed: Correction Required",
    summary:
      "One or more uploaded documents or details need correction before we can apply.",
    nextAction:
      "Check the rejected document reason below and upload a clear new copy.",
  },
  READY_FOR_APPLICATION: {
    title: "Verified & Ready for Government Portal",
    summary:
      "All your documents and details have been verified by our operator.",
    nextAction:
      "Our team is submitting your application on the official UP government portal.",
  },
  COMPLETED: {
    title: "Completed & Ready",
    summary:
      "Your government application is approved and your final document is ready.",
    nextAction:
      "Download your certificate below or collect the printed copy from the cyber cafe.",
  },
  CANCELLED: {
    title: "Request Cancelled",
    summary: "This service request was cancelled and will not be processed.",
    nextAction: "You can start a new service request anytime from Services.",
  },
};

export const APPLICATION_STATUS_TEXT: Record<ApplicationStatus, string> = {
  NOT_SUBMITTED: "Not yet submitted on government portal",
  SUBMITTED: "Submitted on government portal",
  PROCESSING: "Under processing at government department",
  APPROVED: "Approved by government department",
  REJECTED: "Rejected by government department",
  CORRECTION_REQUIRED: "Government portal requested correction",
};

export function getTimelineEventDisplay(eventType: string): {
  title: string;
  icon: string;
  tone: "blue" | "emerald" | "amber" | "rose" | "slate";
} {
  switch (eventType) {
    case "REQUEST_CREATED":
      return { title: "Application Submitted", icon: "📝", tone: "blue" };
    case "DRAFT_SUBMITTED":
      return { title: "Draft Completed & Submitted", icon: "📨", tone: "blue" };
    case "FIELDS_UPDATED":
      return { title: "Application Details Updated", icon: "✏️", tone: "slate" };
    case "DOCUMENT_UPLOADED":
      return { title: "Document Uploaded", icon: "📎", tone: "blue" };
    case "DOCUMENT_DELETED":
      return { title: "Document Removed", icon: "🗑️", tone: "slate" };
    case "DOCUMENT_VERIFIED":
      return { title: "Document Verified by Operator", icon: "✅", tone: "emerald" };
    case "DOCUMENT_REJECTED":
      return { title: "Document Needs Re-upload", icon: "⚠️", tone: "rose" };
    case "STATUS_CHANGED":
      return { title: "Request Status Updated", icon: "🔄", tone: "amber" };
    case "APPLICATION_RECORD_CREATED":
      return {
        title: "Applied on Government Portal",
        icon: "🏛️",
        tone: "blue",
      };
    case "APPLICATION_STATUS_UPDATED":
      return {
        title: "Government Portal Status Updated",
        icon: "🏛️",
        tone: "amber",
      };
    case "FINAL_DOCUMENT_UPLOADED":
      return { title: "Final Certificate Uploaded", icon: "🎉", tone: "emerald" };
    case "FINAL_DOCUMENT_COLLECTED":
      return {
        title: "Printed Copy Collected at Cafe",
        icon: "🤝",
        tone: "emerald",
      };
    default:
      return {
        title: eventType.replace(/_/g, " "),
        icon: "•",
        tone: "slate",
      };
  }
}

export function getRequiredDocumentStats(
  requirements: DocumentRequirement[] = [],
  documents: Pick<
    RequestDocument,
    "documentRequirementId" | "documentNameSnapshot" | "verificationStatus" | "documentType"
  >[] = []
) {
  const customerDocs = documents.filter(
    (d) => d.documentType !== "FINAL_DOCUMENT"
  );
  const requiredReqs = requirements.filter((r) => r.isRequired);

  let uploadedRequiredCount = 0;
  let verifiedRequiredCount = 0;

  for (const req of requiredReqs) {
    const matches = customerDocs.filter((d) =>
      req.id
        ? d.documentRequirementId === req.id
        : d.documentNameSnapshot === req.label
    );
    if (matches.length > 0) {
      uploadedRequiredCount += 1;
    }
    if (matches.some((m) => m.verificationStatus === "VERIFIED")) {
      verifiedRequiredCount += 1;
    }
  }

  const rejectedCount = customerDocs.filter(
    (d) => d.verificationStatus === "REJECTED"
  ).length;

  return {
    totalRequired: requiredReqs.length,
    uploadedRequired: uploadedRequiredCount,
    verifiedRequired: verifiedRequiredCount,
    missingRequired: Math.max(0, requiredReqs.length - uploadedRequiredCount),
    rejectedCount,
    totalUploaded: customerDocs.length,
  };
}
