"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ApiError,
  createCustomerRequest,
  deleteCustomerDocument,
  getCustomerDocumentDownloadUrl,
  getCustomerMe,
  getServiceBySlug,
  uploadCustomerDocument,
} from "@/lib/api";
import type {
  CustomerProfile,
  ServiceDetail,
  ServiceRequestDetail,
} from "@/types";
import DynamicFormRenderer from "@/components/DynamicFormRenderer";
import DocumentUploadPanel from "@/components/DocumentUploadPanel";
import {
  formatAllowedFileTypes,
  formatFileSize,
  getRequiredDocumentStats,
} from "@/lib/formatters";

export default function ServiceDetailPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params.slug;

  const [service, setService] = useState<ServiceDetail | null>(null);
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [createdRequest, setCreatedRequest] =
    useState<ServiceRequestDetail | null>(null);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getServiceBySlug(slug), getCustomerMe()])
      .then(([serviceRes, custRes]) => {
        if (!active) return;
        if (serviceRes.status === "fulfilled") {
          setService(serviceRes.value.data);
        } else {
          setError(
            serviceRes.reason instanceof Error
              ? serviceRes.reason.message
              : "Service not found."
          );
        }

        if (custRes.status === "fulfilled") {
          setCustomer(custRes.value.data.customer);
        } else {
          setCustomer(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const handleCreateRequest = async (
    values: Record<string, unknown>,
    notes: string
  ) => {
    if (!service) return;
    setError(null);
    setServerErrors({});

    try {
      setSubmitting(true);
      const res = await createCustomerRequest({
        serviceSlug: service.slug,
        fields: values,
        notes: notes || undefined,
      });
      setCreatedRequest(res.data);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.errors) {
          const map: Record<string, string> = {};
          for (const item of err.errors) {
            if (item.field) map[item.field] = item.message;
          }
          setServerErrors(map);
        }
      } else {
        setError("Failed to submit service request.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleUploadDoc = async (documentKey: string, file: File) => {
    if (!createdRequest) return;
    const res = await uploadCustomerDocument(
      createdRequest.id,
      documentKey,
      file
    );
    setCreatedRequest((prev) =>
      prev
        ? {
            ...prev,
            documents: [res.data, ...(prev.documents || [])],
          }
        : prev
    );
  };

  const handleDeleteDoc = async (documentId: string) => {
    if (!createdRequest) return;
    await deleteCustomerDocument(createdRequest.id, documentId);
    setCreatedRequest((prev) =>
      prev
        ? {
            ...prev,
            documents: (prev.documents || []).filter(
              (d) => d.id !== documentId
            ),
          }
        : prev
    );
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!service) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
          <h1 className="text-lg font-bold">Service Unavailable</h1>
          <p className="mt-1 text-sm">{error || "Service not found."}</p>
          <Link
            href="/"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-blue-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Back to Services
          </Link>
        </div>
      </div>
    );
  }

  const currentStep = !customer ? 1 : createdRequest ? 3 : 2;
  const docStats = createdRequest
    ? getRequiredDocumentStats(
        service.version.documentRequirements,
        createdRequest.documents || []
      )
    : null;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:py-8">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-600">
        <Link href="/" className="font-semibold text-blue-800 hover:underline">
          ← All Services
        </Link>{" "}
        <span aria-hidden="true">/</span>{" "}
        <span className="font-medium text-slate-900">{service.name}</span>
      </nav>

      {/* Clear 3-Step Citizen Wizard Progress */}
      <nav aria-label="Application steps">
        <ol className="grid gap-2.5 sm:grid-cols-3">
          {[
            { num: 1, title: "Verify Mobile (OTP)", done: currentStep > 1 },
            { num: 2, title: "Fill Details", done: currentStep > 2 },
            { num: 3, title: "Upload Documents", done: false },
          ].map((st) => {
            const active = st.num === currentStep;
            return (
              <li
                key={st.num}
                aria-current={active ? "step" : undefined}
                className={`flex items-center gap-3 rounded-xl border p-3 text-sm ${
                  st.done
                    ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                    : active
                      ? "border-blue-400 bg-blue-50 text-blue-950 font-semibold"
                      : "border-slate-200 bg-white text-slate-500"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    st.done
                      ? "bg-emerald-700 text-white"
                      : active
                        ? "bg-blue-900 text-white"
                        : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {st.done ? "✓" : st.num}
                </span>
                <span>{st.title}</span>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Service Overview + Document Guide */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-900 border border-blue-200">
          {service.category.name}
        </span>

        <h1 className="mt-3 text-2xl font-bold text-slate-900">
          {service.name}
        </h1>
        {service.description && (
          <p className="mt-1.5 text-sm text-slate-600">{service.description}</p>
        )}

        {!createdRequest && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-sm font-bold text-slate-900">
              Keep These Documents Ready Before Applying
            </h2>
            <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {service.version.documentRequirements.map((doc) => (
                <li
                  key={doc.documentKey}
                  className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">{doc.label}</p>
                    <p className="mt-0.5 text-slate-600">
                      {formatAllowedFileTypes(doc.allowedMimeTypes)} • Max{" "}
                      {formatFileSize(doc.maxSizeBytes)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      doc.isRequired
                        ? "bg-rose-50 text-rose-800 border border-rose-200"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {doc.isRequired ? "Required" : "Optional"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Main Step Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
        {!customer ? (
          <div className="py-6 text-center">
            <h2 className="text-lg font-bold text-slate-900">
              Step 1: Verify Your Mobile Number
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
              We use a quick 6-digit OTP so your application stays linked to
              your phone number and you can track it anytime.
            </p>
            <Link
              href={`/login?next=${encodeURIComponent(`/services/${service.slug}`)}`}
              className="mt-5 inline-flex min-h-12 w-full sm:w-auto items-center justify-center rounded-xl bg-blue-900 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-950"
            >
              Verify Phone via OTP →
            </Link>
          </div>
        ) : createdRequest ? (
          <div className="space-y-6">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
              <p className="text-sm font-bold">
                ✓ Application Details Saved!
              </p>
              <p className="mt-1 text-xs">
                Now upload your documents below. Each upload is saved
                immediately.
              </p>
            </div>

            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Step 3: Upload Your Documents
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Tap &ldquo;Tap to Upload Photo / PDF&rdquo; next to each
                document below.
              </p>
            </div>

            <DocumentUploadPanel
              requestId={createdRequest.id}
              requirements={service.version.documentRequirements}
              documents={createdRequest.documents || []}
              editable
              onUpload={handleUploadDoc}
              onDelete={handleDeleteDoc}
              getDownloadUrl={(docId) =>
                getCustomerDocumentDownloadUrl(createdRequest.id, docId)
              }
            />

            <div className="flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-medium text-slate-600">
                {docStats && docStats.missingRequired > 0
                  ? `${docStats.missingRequired} required document(s) still missing — you can upload now or finish later from My Applications.`
                  : "All required documents uploaded! Click below to track your request."}
              </p>
              <button
                type="button"
                onClick={() => router.push(`/requests/${createdRequest.id}`)}
                className="min-h-12 w-full sm:w-auto shrink-0 rounded-xl bg-blue-900 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-950"
              >
                {docStats && docStats.missingRequired > 0
                  ? "Save & Track Request →"
                  : "Done — Track My Request →"}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-5 border-b border-slate-100 pb-4">
              <h2 className="text-lg font-bold text-slate-900">
                Step 2: Fill Your Details
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Applying as <strong>{customer.fullName}</strong> (Mobile:{" "}
                {customer.phone})
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
              >
                ⚠ {error}
              </div>
            )}

            <DynamicFormRenderer
              fields={service.version.fields}
              busy={submitting}
              serverErrors={serverErrors}
              submitLabel="Save Details & Go to Document Upload →"
              onSubmit={handleCreateRequest}
            />
          </div>
        )}
      </div>
    </div>
  );
}
