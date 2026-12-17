"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ApiError,
  deleteCustomerDocument,
  getCustomerDocumentDownloadUrl,
  getMyRequestById,
  uploadCustomerDocument,
} from "@/lib/api";
import type { RequestStatus, ServiceRequestDetail } from "@/types";
import {
  ApplicationStatusBadge,
  RequestStatusBadge,
  SourceBadge,
} from "@/components/StatusBadge";
import DocumentUploadPanel from "@/components/DocumentUploadPanel";
import RequestProgressStepper from "@/components/RequestProgressStepper";
import {
  APPLICATION_STATUS_TEXT,
  formatFileSize,
  formatIndianDateTime,
  getRequiredDocumentStats,
  getTimelineEventDisplay,
  REQUEST_STATUS_EXPLANATION,
  shortRequestRef,
} from "@/lib/formatters";

const EDITABLE_STATUSES: RequestStatus[] = [
  "DRAFT",
  "CREATED",
  "CORRECTION_REQUIRED",
];

export default function CustomerRequestDetailPage() {
  const params = useParams<{ id: string }>();
  const requestId = params.id;

  const [request, setRequest] = useState<ServiceRequestDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRequest = useCallback(async () => {
    try {
      const res = await getMyRequestById(requestId);
      setRequest(res.data);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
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
    getMyRequestById(requestId)
      .then((res) => {
        if (!active) return;
        setRequest(res.data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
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

  const handleUpload = async (documentKey: string, file: File) => {
    await uploadCustomerDocument(requestId, documentKey, file);
    await loadRequest();
  };

  const handleDelete = async (documentId: string) => {
    await deleteCustomerDocument(requestId, documentId);
    await loadRequest();
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (needsAuth) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Verify Mobile to View Application
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Please log in with your verified phone number to view this
            application.
          </p>
          <Link
            href={`/login?next=${encodeURIComponent(`/requests/${requestId}`)}`}
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-900 px-6 py-3 text-sm font-semibold text-white"
          >
            Login with Mobile OTP
          </Link>
        </div>
      </div>
    );
  }

  if (!request) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
          <h1 className="text-lg font-bold">Application Not Found</h1>
          <p className="mt-1 text-sm">{error}</p>
          <Link
            href="/dashboard"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-blue-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Back to My Applications
          </Link>
        </div>
      </div>
    );
  }

  const editable = EDITABLE_STATUSES.includes(request.requestStatus);
  const statusInfo = REQUEST_STATUS_EXPLANATION[request.requestStatus];
  const docStats = getRequiredDocumentStats(
    request.serviceVersion.documentRequirements,
    request.documents
  );
  const finalDocs = request.documents.filter(
    (d) => d.documentType === "FINAL_DOCUMENT"
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:py-8">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-600">
        <Link
          href="/dashboard"
          className="font-semibold text-blue-800 hover:underline"
        >
          ← My Applications
        </Link>{" "}
        <span aria-hidden="true">/</span>{" "}
        <span className="font-mono font-semibold text-slate-900">
          {shortRequestRef(request.id)}
        </span>
      </nav>

      {/* Citizen Status + Visual 4-Stage Stepper */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold text-slate-500">
            {shortRequestRef(request.id)}
          </span>
          <SourceBadge source={request.source} />
          <RequestStatusBadge status={request.requestStatus} />
        </div>

        <h1 className="mt-3 text-2xl font-bold text-slate-900">
          {request.serviceVersion.service.name}
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Submitted on {formatIndianDateTime(request.createdAt)}
        </p>

        {/* Plain-language status card */}
        <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
          <p className="text-sm font-bold text-blue-950">{statusInfo.title}</p>
          <p className="mt-1 text-sm text-slate-700">{statusInfo.nextAction}</p>
        </div>

        <RequestProgressStepper
          status={request.requestStatus}
          missingRequiredDocs={docStats.missingRequired}
          totalRequiredDocs={docStats.totalRequired}
        />

        {request.notes && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-700">
            <strong>Your Note:</strong> {request.notes}
          </div>
        )}
      </section>

      {/* Action Needed Alert if missing required docs or rejected docs */}
      {editable && (docStats.missingRequired > 0 || docStats.rejectedCount > 0) && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="text-sm text-amber-950">
            <p className="font-bold">⚠ Action Needed on Your Documents</p>
            <p className="mt-0.5 text-xs sm:text-sm">
              {docStats.rejectedCount > 0
                ? `${docStats.rejectedCount} uploaded document(s) need a clearer copy. `
                : ""}
              {docStats.missingRequired > 0
                ? `${docStats.missingRequired} required document(s) are still missing.`
                : ""}
            </p>
          </div>
          <a
            href="#documents-section"
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-amber-900 px-4 py-2 text-xs font-bold text-white hover:bg-amber-950"
          >
            Go to Upload ↓
          </a>
        </div>
      )}

      {/* Final Documents Highlight (if available) */}
      {finalDocs.length > 0 && (
        <section
          className={`rounded-2xl border p-5 sm:p-6 shadow-xs ${
            request.requestStatus === "COMPLETED"
              ? "border-emerald-300 bg-emerald-50"
              : "border-blue-200 bg-blue-50"
          }`}
        >
          <h2 className="text-lg font-bold text-slate-900">
            {request.requestStatus === "COMPLETED"
              ? "🎉 Your Final Document Is Ready"
              : "📄 Final Certificate Uploaded"}
          </h2>
          <p className="mt-1 text-sm text-slate-700">
            {request.requestStatus === "COMPLETED"
              ? "You can download your digital copy below or collect a printed copy from our cyber cafe."
              : "Our operator has uploaded your final certificate. Digital download will unlock as soon as the request is marked Completed."}
          </p>

          {request.history.some(
            (h) => h.eventType === "FINAL_DOCUMENT_COLLECTED"
          ) && (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-white px-3 py-1 text-xs font-bold text-emerald-900">
              ✓ Printed copy collected from cyber cafe
            </p>
          )}

          <ul className="mt-4 space-y-2.5">
            {finalDocs.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white p-3.5"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {doc.documentNameSnapshot}
                  </p>
                  <p className="text-xs text-slate-600">
                    {doc.originalFilename} • {formatFileSize(doc.sizeBytes)}
                  </p>
                </div>
                {request.requestStatus === "COMPLETED" ? (
                  <a
                    href={getCustomerDocumentDownloadUrl(request.id, doc.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
                  >
                    Download Certificate
                  </a>
                ) : (
                  <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
                    Pending Final Completion
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Required & Optional Documents */}
      <section
        id="documents-section"
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs"
      >
        <div className="mb-4">
          <h2 className="text-lg font-bold text-slate-900">Your Documents</h2>
          <p className="mt-1 text-sm text-slate-600">
            {editable
              ? "Required documents must be uploaded before our operator submits your application."
              : "Your documents are locked while your application is being processed."}
          </p>
        </div>

        <DocumentUploadPanel
          requestId={request.id}
          requirements={request.serviceVersion.documentRequirements}
          documents={request.documents}
          editable={editable}
          onUpload={handleUpload}
          onDelete={handleDelete}
          getDownloadUrl={(docId) =>
            getCustomerDocumentDownloadUrl(request.id, docId)
          }
        />
      </section>

      {/* Human-Friendly Activity Timeline */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">
          Application Timeline
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Step-by-step updates from submission to completion.
        </p>

        <ol className="mt-5 space-y-4">
          {request.history.map((item) => {
            const ev = getTimelineEventDisplay(item.eventType);
            return (
              <li
                key={item.id}
                className="flex items-start gap-3.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
              >
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-base shadow-xs border border-slate-200"
                >
                  {ev.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900">
                      {ev.title}
                    </p>
                    <time className="text-xs font-medium text-slate-500">
                      {formatIndianDateTime(item.createdAt)}
                    </time>
                  </div>
                  {item.note && (
                    <p className="mt-1 text-sm text-slate-700">{item.note}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Government Portal Records + Submitted Details */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <h2 className="text-lg font-bold text-slate-900">
            Government Portal Status
          </h2>
          {request.applicationRecords.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">
              Not filed on the government portal yet. Once our operator verifies
              all your documents, your official portal reference number will
              appear here.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {request.applicationRecords.map((app) => (
                <li
                  key={app.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {app.portalName}
                    </span>
                    <ApplicationStatusBadge status={app.applicationStatus} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {APPLICATION_STATUS_TEXT[app.applicationStatus]}
                  </p>
                  {app.applicationReferenceNumber && (
                    <p className="mt-2 rounded-lg bg-white px-3 py-1.5 font-mono text-xs font-semibold text-slate-800 border border-slate-200">
                      Reference No: {app.applicationReferenceNumber}
                    </p>
                  )}
                  {app.remarks && (
                    <p className="mt-2 text-xs text-slate-700">{app.remarks}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <h2 className="text-lg font-bold text-slate-900">
            Details You Submitted
          </h2>
          <dl className="mt-3 divide-y divide-slate-100">
            {request.fieldValues.map((fv) => (
              <div
                key={fv.fieldKey}
                className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:justify-between sm:gap-4"
              >
                <dt className="text-xs font-semibold text-slate-500">
                  {fv.fieldLabelSnapshot}
                </dt>
                <dd className="text-sm font-medium text-slate-900 sm:text-right">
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
        </section>
      </div>
    </div>
  );
}
