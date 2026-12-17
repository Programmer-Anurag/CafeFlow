"use client";

import { useId, useState } from "react";
import type { DocumentRequirement, RequestDocument } from "@/types";
import { VerificationStatusBadge } from "./StatusBadge";
import ConfirmDialog from "./ConfirmDialog";
import {
  formatAllowedFileTypes,
  formatFileSize,
  formatIndianDateTime,
  getRequiredDocumentStats,
} from "@/lib/formatters";

interface DocumentUploadPanelProps {
  requestId: string;
  requirements: DocumentRequirement[];
  documents: RequestDocument[];
  editable: boolean;
  onUpload: (documentKey: string, file: File) => Promise<void>;
  onDelete?: (documentId: string) => Promise<void>;
  getDownloadUrl: (documentId: string) => string;
}

export default function DocumentUploadPanel({
  requirements,
  documents,
  editable,
  onUpload,
  onDelete,
  getDownloadUrl,
}: DocumentUploadPanelProps) {
  const progressLabelId = useId();
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [docToDelete, setDocToDelete] = useState<RequestDocument | null>(null);
  const [deleting, setDeleting] = useState(false);

  const customerDocs = documents.filter(
    (d) => d.documentType !== "FINAL_DOCUMENT"
  );

  const stats = getRequiredDocumentStats(requirements, customerDocs);

  // Show required documents first, optional documents after
  const sortedRequirements = [...requirements].sort((a, b) => {
    if (a.isRequired === b.isRequired) return 0;
    return a.isRequired ? -1 : 1;
  });

  const handleFileChange = async (
    req: DocumentRequirement,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setErrorMsg(null);
    setStatusMsg(null);

    if (
      req.allowedMimeTypes.length > 0 &&
      !req.allowedMimeTypes.includes(file.type.toLowerCase())
    ) {
      setErrorMsg(
        `${req.label}: This file format is not supported. Please choose a ${formatAllowedFileTypes(req.allowedMimeTypes)} file.`
      );
      return;
    }

    if (req.maxSizeBytes && file.size > req.maxSizeBytes) {
      setErrorMsg(
        `${req.label}: This file is ${formatFileSize(file.size)}, which is larger than the ${formatFileSize(req.maxSizeBytes)} limit. Please select a smaller file.`
      );
      return;
    }

    try {
      setUploadingKey(req.documentKey);
      await onUpload(req.documentKey, file);
      setStatusMsg(`${req.label} uploaded successfully.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to upload document."
      );
    } finally {
      setUploadingKey(null);
    }
  };

  const confirmDelete = async () => {
    if (!docToDelete || !onDelete) return;
    try {
      setDeleting(true);
      await onDelete(docToDelete.id);
      setStatusMsg(`${docToDelete.documentNameSnapshot} removed.`);
      setDocToDelete(null);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to remove document."
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Native <progress> checklist tracker */}
      {stats.totalRequired > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <label
              id={progressLabelId}
              className="font-bold text-slate-900"
            >
              Required Documents Progress
            </label>
            <span
              className={`text-xs font-bold ${
                stats.missingRequired === 0
                  ? "text-emerald-800"
                  : "text-blue-900"
              }`}
            >
              {stats.missingRequired === 0
                ? `✓ All ${stats.totalRequired} required documents uploaded`
                : `${stats.uploadedRequired} of ${stats.totalRequired} required uploaded`}
            </span>
          </div>
          <progress
            aria-labelledby={progressLabelId}
            value={stats.uploadedRequired}
            max={stats.totalRequired}
            className={`doc-progress mt-2.5 ${
              stats.missingRequired === 0 ? "is-complete" : ""
            }`}
          />
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
        >
          ✓ {statusMsg}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          ⚠ {errorMsg}
        </div>
      )}

      {sortedRequirements.map((req) => {
        const matchingDocs = customerDocs.filter((doc) =>
          req.id
            ? doc.documentRequirementId === req.id
            : doc.documentNameSnapshot === req.label
        );
        const maxCount = req.maxFileCount || 1;
        const canUploadMore = editable && matchingDocs.length < maxCount;
        const isUploading = uploadingKey === req.documentKey;
        const hasRejected = matchingDocs.some(
          (d) => d.verificationStatus === "REJECTED"
        );
        const hasUploaded = matchingDocs.length > 0;

        const cardTone = hasRejected
          ? "border-rose-300 bg-rose-50/30"
          : hasUploaded
            ? "border-emerald-200 bg-white"
            : req.isRequired
              ? "border-amber-300 bg-amber-50/20"
              : "border-slate-200 bg-white";

        return (
          <article
            key={req.documentKey}
            className={`citizen-card rounded-2xl border p-4 sm:p-5 shadow-xs ${cardTone}`}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">
                    {req.label}
                  </h3>
                  {req.isRequired ? (
                    <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-800 border border-rose-200">
                      Required
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 border border-slate-200">
                      Optional
                    </span>
                  )}

                  {!hasUploaded && req.isRequired && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      Not Uploaded Yet
                    </span>
                  )}
                </div>

                {req.description && (
                  <p className="text-sm text-slate-600">{req.description}</p>
                )}

                <p className="text-xs font-medium text-slate-600">
                  Accepted:{" "}
                  <strong className="text-slate-800">
                    {formatAllowedFileTypes(req.allowedMimeTypes)}
                  </strong>{" "}
                  • Maximum size:{" "}
                  <strong className="text-slate-800">
                    {formatFileSize(req.maxSizeBytes)}
                  </strong>
                  {maxCount > 1 ? ` • Up to ${maxCount} files` : ""}
                </p>
              </div>

              {canUploadMore && (
                <label className="inline-flex min-h-12 w-full sm:w-auto shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-950">
                  <input
                    type="file"
                    accept={req.allowedMimeTypes.join(",")}
                    disabled={isUploading}
                    onChange={(e) => handleFileChange(req, e)}
                    className="sr-only"
                  />
                  <span aria-hidden="true">📤</span>
                  <span>
                    {isUploading
                      ? "Uploading..."
                      : hasUploaded
                        ? "Upload Another File"
                        : "Tap to Upload Photo / PDF"}
                  </span>
                </label>
              )}
            </div>

            {matchingDocs.length > 0 && (
              <ul className="mt-4 space-y-2.5">
                {matchingDocs.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span aria-hidden="true" className="text-base">
                          {doc.mimeType.includes("pdf") ? "📄" : "🖼️"}
                        </span>
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {doc.originalFilename}
                        </p>
                      </div>
                      <p className="text-xs text-slate-600">
                        {formatFileSize(doc.sizeBytes)} • Uploaded{" "}
                        {formatIndianDateTime(doc.uploadedAt)}
                      </p>
                      {doc.verificationStatus === "REJECTED" && (
                        <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                          <strong>Why it was rejected:</strong>{" "}
                          {doc.rejectionReason || "Please upload a clearer copy."}
                          {editable &&
                            " Remove this file and tap Upload above to submit a new copy."}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <VerificationStatusBadge
                        status={doc.verificationStatus}
                      />
                      <a
                        href={getDownloadUrl(doc.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                      >
                        View File
                      </a>
                      {editable && onDelete && (
                        <button
                          type="button"
                          onClick={() => setDocToDelete(doc)}
                          className="inline-flex min-h-10 items-center rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </article>
        );
      })}

      <ConfirmDialog
        open={Boolean(docToDelete)}
        title="Remove this document?"
        description={`Are you sure you want to remove "${docToDelete?.originalFilename ?? ""}"? If it is a required document, please upload a new copy afterwards.`}
        confirmLabel="Yes, Remove"
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDocToDelete(null)}
      />
    </div>
  );
}
