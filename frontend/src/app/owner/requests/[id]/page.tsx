"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  ApiError,
  createOwnerApplicationRecord,
  getOwnerDocumentDownloadUrl,
  getOwnerRequestById,
  recordPhysicalCollection,
  updateOwnerApplicationRecord,
  updateOwnerRequestFields,
  updateOwnerRequestStatus,
  uploadOwnerDocument,
  uploadOwnerFinalDocument,
  verifyOwnerDocument,
} from "@/lib/api";
import type {
  ApplicationRecord,
  ApplicationStatus,
  RequestDocument,
  RequestStatus,
  ServiceRequestDetail,
} from "@/types";
import {
  ApplicationStatusBadge,
  RequestStatusBadge,
  SourceBadge,
  VerificationStatusBadge,
} from "@/components/StatusBadge";
import DynamicFormRenderer from "@/components/DynamicFormRenderer";

const APPLICATION_STATUSES: ApplicationStatus[] = [
  "NOT_SUBMITTED",
  "SUBMITTED",
  "PROCESSING",
  "APPROVED",
  "REJECTED",
  "CORRECTION_REQUIRED",
];

const TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  DRAFT: ["CREATED", "CANCELLED"],
  CREATED: [
    "UNDER_REVIEW",
    "CORRECTION_REQUIRED",
    "READY_FOR_APPLICATION",
    "CANCELLED",
  ],
  UNDER_REVIEW: ["CORRECTION_REQUIRED", "READY_FOR_APPLICATION", "CANCELLED"],
  CORRECTION_REQUIRED: ["UNDER_REVIEW", "READY_FOR_APPLICATION", "CANCELLED"],
  READY_FOR_APPLICATION: [
    "UNDER_REVIEW",
    "CORRECTION_REQUIRED",
    "COMPLETED",
    "CANCELLED",
  ],
  COMPLETED: [],
  CANCELLED: [],
};

export default function OwnerRequestReviewPage() {
  const params = useParams<{ id: string }>();
  const requestId = params.id;

  const [request, setRequest] = useState<ServiceRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Status update state
  const [nextStatus, setNextStatus] = useState<RequestStatus | "">("");
  const [statusNote, setStatusNote] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Field editing state
  const [editingFields, setEditingFields] = useState(false);
  const [savingFields, setSavingFields] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Document upload & verification state
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [verifyingDocId, setVerifyingDocId] = useState<string | null>(null);

  // Native <dialog> for rejecting a document with reason
  const rejectDialogRef = useRef<HTMLDialogElement>(null);
  const rejectTitleId = useId();
  const [docToReject, setDocToReject] = useState<RequestDocument | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  // Government application tracking state
  const [portalName, setPortalName] = useState("e-District UP");
  const [appRefNumber, setAppRefNumber] = useState("");
  const [appStatus, setAppStatus] = useState<ApplicationStatus>("SUBMITTED");
  const [appSubmittedAt, setAppSubmittedAt] = useState("");
  const [appRemarks, setAppRemarks] = useState("");
  const [savingApp, setSavingApp] = useState(false);

  // Edit application modal state
  const editAppDialogRef = useRef<HTMLDialogElement>(null);
  const editAppTitleId = useId();
  const [editingApp, setEditingApp] = useState<ApplicationRecord | null>(null);
  const [editAppStatus, setEditAppStatus] =
    useState<ApplicationStatus>("SUBMITTED");
  const [editAppRef, setEditAppRef] = useState("");
  const [editAppRemarks, setEditAppRemarks] = useState("");
  const [updatingApp, setUpdatingApp] = useState(false);

  // Final document & delivery state
  const [finalDocName, setFinalDocName] = useState(
    "Approved Certificate / Final Document"
  );
  const [markCompletedOnUpload, setMarkCompletedOnUpload] = useState(true);
  const [uploadingFinal, setUploadingFinal] = useState(false);
  const [recordingCollection, setRecordingCollection] = useState(false);

  const loadRequest = useCallback(async () => {
    try {
      const res = await getOwnerRequestById(requestId);
      setRequest(res.data);
      const allowed = TRANSITIONS[res.data.requestStatus] || [];
      setNextStatus(allowed[0] || "");
      setError(null);
      setNeedsAuth(false);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setNeedsAuth(true);
      } else {
        setError(
          err instanceof Error ? err.message : "Unable to load request."
        );
      }
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    let active = true;
    getOwnerRequestById(requestId)
      .then((res) => {
        if (!active) return;
        setRequest(res.data);
        const allowed = TRANSITIONS[res.data.requestStatus] || [];
        setNextStatus(allowed[0] || "");
        setError(null);
        setNeedsAuth(false);
      })
      .catch((err) => {
        if (!active) return;
        if (
          err instanceof ApiError &&
          (err.status === 401 || err.status === 403)
        ) {
          setNeedsAuth(true);
        } else {
          setError(
            err instanceof Error ? err.message : "Unable to load request."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [requestId]);

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nextStatus) return;
    setError(null);
    setSuccessMsg(null);

    try {
      setUpdatingStatus(true);
      await updateOwnerRequestStatus(requestId, {
        status: nextStatus,
        note: statusNote.trim() || undefined,
      });
      setStatusNote("");
      setSuccessMsg(`Status updated to ${nextStatus.replace(/_/g, " ")}.`);
      await loadRequest();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update status."
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSaveFields = async (
    values: Record<string, unknown>,
    notes: string,
    isDraft: boolean
  ) => {
    setError(null);
    setSuccessMsg(null);
    setFieldErrors({});
    try {
      setSavingFields(true);
      const submitDraft =
        request?.requestStatus === "DRAFT" && !isDraft;
      await updateOwnerRequestFields(requestId, {
        fields: values,
        submit: submitDraft,
        notes: notes || undefined,
      });
      setEditingFields(false);
      setSuccessMsg(
        submitDraft
          ? "Draft completed and submitted."
          : "Form fields updated successfully."
      );
      await loadRequest();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.errors) {
          const map: Record<string, string> = {};
          for (const item of err.errors) {
            if (item.field) map[item.field] = item.message;
          }
          setFieldErrors(map);
        }
      } else {
        setError("Failed to update fields.");
      }
    } finally {
      setSavingFields(false);
    }
  };

  const handleOwnerUpload = async (
    documentKey: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    try {
      setUploadingKey(documentKey);
      await uploadOwnerDocument(requestId, documentKey, file);
      setSuccessMsg("Document uploaded successfully.");
      await loadRequest();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadingKey(null);
    }
  };

  const handleVerifyDoc = async (docId: string) => {
    setError(null);
    setSuccessMsg(null);
    try {
      setVerifyingDocId(docId);
      await verifyOwnerDocument(requestId, docId, { status: "VERIFIED" });
      setSuccessMsg("Document marked as VERIFIED.");
      await loadRequest();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Document verification failed."
      );
    } finally {
      setVerifyingDocId(null);
    }
  };

  const handleCreateApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    try {
      setSavingApp(true);
      await createOwnerApplicationRecord(requestId, {
        portalName: portalName.trim(),
        applicationReferenceNumber: appRefNumber.trim() || undefined,
        applicationStatus: appStatus,
        submittedAt: appSubmittedAt || undefined,
        remarks: appRemarks.trim() || undefined,
      });
      setAppRefNumber("");
      setAppRemarks("");
      setSuccessMsg("Government portal application attempt logged.");
      await loadRequest();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to log application attempt."
      );
    } finally {
      setSavingApp(false);
    }
  };

  const openEditAppDialog = (app: ApplicationRecord) => {
    setEditingApp(app);
    setEditAppStatus(app.applicationStatus);
    setEditAppRef(app.applicationReferenceNumber || "");
    setEditAppRemarks(app.remarks || "");
    editAppDialogRef.current?.showModal();
  };

  const handleUpdateApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApp) return;
    setError(null);
    setSuccessMsg(null);
    try {
      setUpdatingApp(true);
      await updateOwnerApplicationRecord(requestId, editingApp.id, {
        applicationStatus: editAppStatus,
        applicationReferenceNumber: editAppRef.trim() || null,
        remarks: editAppRemarks.trim() || null,
      });
      editAppDialogRef.current?.close();
      setEditingApp(null);
      setSuccessMsg("Government application status updated.");
      await loadRequest();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update application attempt."
      );
    } finally {
      setUpdatingApp(false);
    }
  };

  const handleFinalDocUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    try {
      setUploadingFinal(true);
      await uploadOwnerFinalDocument(
        requestId,
        file,
        finalDocName.trim() || "Approved Certificate",
        markCompletedOnUpload
      );
      setSuccessMsg(
        markCompletedOnUpload
          ? "Final document uploaded and request marked COMPLETED."
          : "Final document uploaded."
      );
      await loadRequest();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Final document upload failed."
      );
    } finally {
      setUploadingFinal(false);
    }
  };

  const handlePhysicalCollection = async () => {
    setError(null);
    setSuccessMsg(null);
    try {
      setRecordingCollection(true);
      await recordPhysicalCollection(requestId);
      setSuccessMsg("Physical collection recorded in audit history.");
      await loadRequest();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to record physical collection."
      );
    } finally {
      setRecordingCollection(false);
    }
  };

  const openRejectDialog = (doc: RequestDocument) => {
    setDocToReject(doc);
    setRejectionReason(doc.rejectionReason || "");
    setRejectError(null);
    rejectDialogRef.current?.showModal();
  };

  const submitRejection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docToReject) return;
    if (rejectionReason.trim().length < 3) {
      setRejectError("Please provide a rejection reason (at least 3 characters).");
      return;
    }

    try {
      setVerifyingDocId(docToReject.id);
      await verifyOwnerDocument(requestId, docToReject.id, {
        status: "REJECTED",
        rejectionReason: rejectionReason.trim(),
      });
      rejectDialogRef.current?.close();
      setDocToReject(null);
      setSuccessMsg("Document marked as REJECTED.");
      await loadRequest();
    } catch (err) {
      setRejectError(
        err instanceof Error ? err.message : "Failed to reject document."
      );
    } finally {
      setVerifyingDocId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (needsAuth) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Owner Login Required
          </h1>
          <Link
            href="/owner/login"
            className="mt-5 inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white"
          >
            Go to Owner Login
          </Link>
        </div>
      </div>
    );
  }

  if (!request) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
          <h1 className="text-lg font-bold">Request Not Found</h1>
          <p className="mt-1 text-sm">{error}</p>
          <Link
            href="/owner/dashboard"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const allowedTransitions = TRANSITIONS[request.requestStatus] || [];
  const initialFieldMap: Record<string, unknown> = {};
  for (const fv of request.fieldValues) {
    initialFieldMap[fv.fieldKey] = fv.value;
  }
  const customerDocs = request.documents.filter(
    (d) => d.documentType !== "FINAL_DOCUMENT"
  );
  const finalDocs = request.documents.filter(
    (d) => d.documentType === "FINAL_DOCUMENT"
  );
  const physicallyCollected = request.history.some(
    (h) => h.eventType === "FINAL_DOCUMENT_COLLECTED"
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link
          href="/owner/dashboard"
          className="font-semibold text-blue-800 hover:underline"
        >
          ← Back to Owner Queue
        </Link>
        <span className="font-mono text-xs text-slate-500">
          Request ID: {request.id}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          ⚠ {error}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
        >
          ✓ {successMsg}
        </div>
      )}

      {/* Top Overview + Status Control */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <SourceBadge source={request.source} />
            <RequestStatusBadge status={request.requestStatus} />
          </div>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            {request.serviceVersion.service.name}
          </h1>
          <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs font-semibold text-slate-500">Customer</p>
              <p className="font-bold text-slate-900">
                {request.customer?.fullName}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500">Phone</p>
              <p className="font-mono font-semibold text-slate-900">
                {request.customer?.phone}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500">Created</p>
              <p className="text-slate-800">
                {new Date(request.createdAt).toLocaleString()}
              </p>
            </div>
          </div>
          {request.notes && (
            <p className="mt-3 text-sm text-slate-700">
              <strong>Notes:</strong> {request.notes}
            </p>
          )}
        </section>

        {/* Status Transition Box */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-base font-bold text-slate-900">
            Update Request Status
          </h2>
          {allowedTransitions.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">
              This request is in a terminal state (
              <strong>{request.requestStatus}</strong>) and cannot be
              transitioned further.
            </p>
          ) : (
            <form onSubmit={handleStatusUpdate} className="mt-4 space-y-3.5">
              <div className="flex flex-col">
                <label
                  htmlFor="next-status-select"
                  className="text-xs font-semibold text-slate-700"
                >
                  Next Status
                </label>
                <select
                  id="next-status-select"
                  value={nextStatus}
                  onChange={(e) =>
                    setNextStatus(e.target.value as RequestStatus)
                  }
                  className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {allowedTransitions.map((st) => (
                    <option key={st} value={st}>
                      {st.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col">
                <label
                  htmlFor="status-note"
                  className="text-xs font-semibold text-slate-700"
                >
                  Audit Note (Optional)
                </label>
                <input
                  id="status-note"
                  type="text"
                  maxLength={500}
                  placeholder="Reason or remarks..."
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={updatingStatus || !nextStatus}
                className="min-h-11 w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {updatingStatus ? "Updating..." : "Save Status Change"}
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Form Fields Review / Edit */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Application Form Fields
            </h2>
            <p className="text-xs text-slate-500">
              Service v{request.serviceVersion.versionNumber}
            </p>
          </div>
          {request.requestStatus !== "COMPLETED" &&
            request.requestStatus !== "CANCELLED" &&
            request.serviceVersion.fields && (
              <button
                type="button"
                onClick={() => setEditingFields((prev) => !prev)}
                className="min-h-10 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                {editingFields
                  ? "Cancel Editing"
                  : request.requestStatus === "DRAFT"
                    ? "Complete Draft Fields"
                    : "Edit Fields"}
              </button>
            )}
        </div>

        {editingFields && request.serviceVersion.fields ? (
          <div className="mt-5 border-t border-slate-100 pt-5">
            <DynamicFormRenderer
              fields={request.serviceVersion.fields}
              initialValues={initialFieldMap}
              notes={request.notes || ""}
              allowDraft={request.requestStatus === "DRAFT"}
              submitLabel={
                request.requestStatus === "DRAFT"
                  ? "Complete & Submit Draft"
                  : "Save Field Updates"
              }
              draftLabel="Save Draft Progress"
              busy={savingFields}
              serverErrors={fieldErrors}
              onSubmit={handleSaveFields}
            />
          </div>
        ) : (
          <dl className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            {request.fieldValues.map((fv) => (
              <div
                key={fv.fieldKey}
                className="flex justify-between gap-2 border-b border-slate-100 py-2.5"
              >
                <dt className="text-xs font-semibold text-slate-500">
                  {fv.fieldLabelSnapshot}
                </dt>
                <dd className="text-sm font-medium text-slate-900 text-right">
                  {fv.value === null || fv.value === undefined || fv.value === ""
                    ? "—"
                    : typeof fv.value === "boolean"
                      ? fv.value
                        ? "Yes"
                        : "No"
                      : Array.isArray(fv.value)
                        ? fv.value.join(", ")
                        : String(fv.value)}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {/* Documents Verification & Counter Upload */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">
          Document Verification &amp; Counter Upload
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Inspect submitted documents, mark them as verified or rejected, or
          upload scanned documents on the customer&apos;s behalf.
        </p>

        {/* Counter Upload Row */}
        <div className="mt-4 flex flex-wrap gap-2">
          {request.serviceVersion.documentRequirements.map((req) => (
            <label
              key={req.documentKey}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-100"
            >
              <input
                type="file"
                accept={req.allowedMimeTypes.join(",")}
                disabled={uploadingKey === req.documentKey}
                onChange={(e) => handleOwnerUpload(req.documentKey, e)}
                className="sr-only"
              />
              <span>
                {uploadingKey === req.documentKey
                  ? "Uploading..."
                  : `+ Upload ${req.label}`}
              </span>
            </label>
          ))}
        </div>

        {customerDocs.length === 0 ? (
          <p className="mt-5 text-sm italic text-slate-500">
            No customer documents uploaded for this request yet.
          </p>
        ) : (
          <ul className="mt-5 divide-y divide-slate-200 rounded-xl border border-slate-200">
            {customerDocs.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-4 p-4"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900">
                    {doc.documentNameSnapshot}
                  </p>
                  <p className="text-xs text-slate-600">
                    {doc.originalFilename} • {Math.round(doc.sizeBytes / 1024)}{" "}
                    KB • {doc.mimeType}
                  </p>
                  {doc.rejectionReason && (
                    <p className="mt-1 text-xs font-semibold text-rose-800">
                      Rejection reason: {doc.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <VerificationStatusBadge status={doc.verificationStatus} />

                  <a
                    href={getOwnerDocumentDownloadUrl(request.id, doc.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    Download
                  </a>

                  <button
                    type="button"
                    disabled={verifyingDocId === doc.id}
                    onClick={() => handleVerifyDoc(doc.id)}
                    className="inline-flex min-h-9 items-center rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    Verify
                  </button>

                  <button
                    type="button"
                    disabled={verifyingDocId === doc.id}
                    onClick={() => openRejectDialog(doc)}
                    className="inline-flex min-h-9 items-center rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Government Portal Application Tracking */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">
          Government Portal Application Records
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Log each filing attempt on external portals (e.g., e-District UP) and
          update its government portal status independently of the cafe status.
        </p>

        {request.applicationRecords.length > 0 && (
          <ul className="mt-4 space-y-3">
            {request.applicationRecords.map((app) => (
              <li
                key={app.id}
                className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {app.portalName}
                    </span>
                    <ApplicationStatusBadge status={app.applicationStatus} />
                  </div>
                  {app.applicationReferenceNumber && (
                    <p className="font-mono text-xs text-slate-800">
                      Reference No: {app.applicationReferenceNumber}
                    </p>
                  )}
                  {app.submittedAt && (
                    <p className="text-xs text-slate-500">
                      Submitted: {new Date(app.submittedAt).toLocaleDateString()}
                    </p>
                  )}
                  {app.remarks && (
                    <p className="text-xs text-slate-700">{app.remarks}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openEditAppDialog(app)}
                  className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  Update Portal Status
                </button>
              </li>
            ))}
          </ul>
        )}

        {request.requestStatus !== "DRAFT" &&
          request.requestStatus !== "CANCELLED" && (
            <form
              onSubmit={handleCreateApplication}
              className="mt-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
            >
              <h3 className="text-sm font-bold text-slate-900">
                + Log New Application Attempt
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex flex-col">
                  <label
                    htmlFor="portal-name"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Portal Name *
                  </label>
                  <input
                    id="portal-name"
                    type="text"
                    required
                    value={portalName}
                    onChange={(e) => setPortalName(e.target.value)}
                    placeholder="e.g. e-District UP"
                    className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div className="flex flex-col">
                  <label
                    htmlFor="app-ref-no"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Application Reference No.
                  </label>
                  <input
                    id="app-ref-no"
                    type="text"
                    value={appRefNumber}
                    onChange={(e) => setAppRefNumber(e.target.value)}
                    placeholder="e.g. 261010012345"
                    className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>

                <div className="flex flex-col">
                  <label
                    htmlFor="app-status-select"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Portal Status
                  </label>
                  <select
                    id="app-status-select"
                    value={appStatus}
                    onChange={(e) =>
                      setAppStatus(e.target.value as ApplicationStatus)
                    }
                    className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {APPLICATION_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col">
                  <label
                    htmlFor="app-submitted-date"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Submission Date
                  </label>
                  <input
                    id="app-submitted-date"
                    type="date"
                    value={appSubmittedAt}
                    onChange={(e) => setAppSubmittedAt(e.target.value)}
                    className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div className="flex flex-col sm:col-span-2 lg:col-span-3">
                  <label
                    htmlFor="app-remarks"
                    className="text-xs font-semibold text-slate-800"
                  >
                    Remarks (Optional)
                  </label>
                  <input
                    id="app-remarks"
                    type="text"
                    value={appRemarks}
                    onChange={(e) => setAppRemarks(e.target.value)}
                    placeholder="e.g. Forwarded to Tehsildar for verification"
                    className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={savingApp}
                    className="min-h-11 w-full rounded-xl bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
                  >
                    {savingApp ? "Saving..." : "Log Application"}
                  </button>
                </div>
              </div>
            </form>
          )}
      </section>

      {/* Final Document Delivery & Physical Handover */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Final Certificate &amp; Delivery
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Upload the approved certificate for authorized digital download,
              and mark when the physical copy is collected at the cafe.
            </p>
          </div>

          {physicallyCollected ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">
              ✓ Physical Copy Collected
            </span>
          ) : (
            <button
              type="button"
              disabled={recordingCollection || finalDocs.length === 0}
              onClick={handlePhysicalCollection}
              className="min-h-10 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
            >
              {recordingCollection
                ? "Recording..."
                : "Mark Physical Copy Collected"}
            </button>
          )}
        </div>

        {finalDocs.length > 0 && (
          <ul className="mt-4 space-y-2.5">
            {finalDocs.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {doc.documentNameSnapshot}
                  </p>
                  <p className="text-xs text-slate-600">
                    {doc.originalFilename} • {Math.round(doc.sizeBytes / 1024)}{" "}
                    KB
                  </p>
                </div>
                <a
                  href={getOwnerDocumentDownloadUrl(request.id, doc.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Download
                </a>
              </li>
            ))}
          </ul>
        )}

        {request.requestStatus !== "DRAFT" &&
          request.requestStatus !== "CANCELLED" && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-end">
              <div className="flex flex-1 flex-col">
                <label
                  htmlFor="final-doc-name"
                  className="text-xs font-semibold text-slate-800"
                >
                  Final Document Label
                </label>
                <input
                  id="final-doc-name"
                  type="text"
                  value={finalDocName}
                  onChange={(e) => setFinalDocName(e.target.value)}
                  className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={markCompletedOnUpload}
                  onChange={(e) => setMarkCompletedOnUpload(e.target.checked)}
                  className="h-4 w-4 rounded"
                />
                <span>Mark COMPLETED on upload</span>
              </label>

              <label className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800">
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  disabled={uploadingFinal}
                  onChange={handleFinalDocUpload}
                  className="sr-only"
                />
                <span>
                  {uploadingFinal
                    ? "Uploading..."
                    : "Upload Final Certificate (PDF/JPG/PNG)"}
                </span>
              </label>
            </div>
          )}
      </section>

      {/* Audit History */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">
          Request Audit History
        </h2>
        <ol className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
          {request.history.map((item) => (
            <li key={item.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-900">
                    {item.eventType.replace(/_/g, " ")}
                  </span>
                  {item.actorUser && (
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      by {item.actorUser.name}
                    </span>
                  )}
                </div>
                <time className="text-xs text-slate-500">
                  {new Date(item.createdAt).toLocaleString()}
                </time>
              </div>
              {item.note && (
                <p className="mt-0.5 text-sm text-slate-600">{item.note}</p>
              )}
            </li>
          ))}
        </ol>
      </section>

      {/* Native <dialog> for Document Rejection */}
      <dialog
        ref={rejectDialogRef}
        aria-labelledby={rejectTitleId}
        onClose={() => {
          if (rejectDialogRef.current) rejectDialogRef.current.returnValue = "";
          setDocToReject(null);
        }}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <h1 id={rejectTitleId} className="text-lg font-bold text-slate-900">
          Reject Document
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Provide a clear reason so the customer knows what needs to be
          re-uploaded for{" "}
          <strong>{docToReject?.documentNameSnapshot}</strong>.
        </p>

        {rejectError && (
          <p role="alert" className="mt-3 text-sm font-medium text-rose-700">
            ⚠ {rejectError}
          </p>
        )}

        <form onSubmit={submitRejection} className="mt-4 space-y-4">
          <div className="flex flex-col">
            <label
              htmlFor="reject-reason-input"
              className="text-xs font-semibold text-slate-800"
            >
              Rejection Reason *
            </label>
            <textarea
              id="reject-reason-input"
              rows={3}
              required
              minLength={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. Photo is blurry, please upload a clear scan."
              className="mt-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              autoFocus
              onClick={() => rejectDialogRef.current?.close("cancel")}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={Boolean(verifyingDocId)}
              className="min-h-11 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
            >
              Confirm Reject
            </button>
          </div>
        </form>
      </dialog>

      {/* Native <dialog> for Updating Application Record */}
      <dialog
        ref={editAppDialogRef}
        aria-labelledby={editAppTitleId}
        onClose={() => {
          if (editAppDialogRef.current) editAppDialogRef.current.returnValue = "";
          setEditingApp(null);
        }}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <h1 id={editAppTitleId} className="text-lg font-bold text-slate-900">
          Update Portal Application
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Portal: <strong>{editingApp?.portalName}</strong>
        </p>

        <form onSubmit={handleUpdateApplication} className="mt-4 space-y-4">
          <div className="flex flex-col">
            <label
              htmlFor="edit-app-status"
              className="text-xs font-semibold text-slate-800"
            >
              Portal Status
            </label>
            <select
              id="edit-app-status"
              value={editAppStatus}
              onChange={(e) =>
                setEditAppStatus(e.target.value as ApplicationStatus)
              }
              className="mt-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {APPLICATION_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col">
            <label
              htmlFor="edit-app-ref"
              className="text-xs font-semibold text-slate-800"
            >
              Reference Number
            </label>
            <input
              id="edit-app-ref"
              type="text"
              value={editAppRef}
              onChange={(e) => setEditAppRef(e.target.value)}
              className="mt-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
            />
          </div>

          <div className="flex flex-col">
            <label
              htmlFor="edit-app-remarks"
              className="text-xs font-semibold text-slate-800"
            >
              Remarks
            </label>
            <textarea
              id="edit-app-remarks"
              rows={2}
              value={editAppRemarks}
              onChange={(e) => setEditAppRemarks(e.target.value)}
              className="mt-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              autoFocus
              onClick={() => editAppDialogRef.current?.close("cancel")}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updatingApp}
              className="min-h-11 rounded-lg bg-blue-900 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
            >
              {updatingApp ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
