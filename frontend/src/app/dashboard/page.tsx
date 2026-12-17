"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, getMyRequests } from "@/lib/api";
import type { ServiceRequestSummary } from "@/types";
import {
  ApplicationStatusBadge,
  RequestStatusBadge,
  SourceBadge,
} from "@/components/StatusBadge";
import {
  formatIndianDate,
  REQUEST_STATUS_EXPLANATION,
  shortRequestRef,
} from "@/lib/formatters";

export default function CustomerDashboardPage() {
  const [requests, setRequests] = useState<ServiceRequestSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getMyRequests()
      .then((res) => {
        if (active) setRequests(res.data);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          setNeedsAuth(true);
        } else {
          setError(
            err instanceof Error ? err.message : "Failed to load requests."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-10">
        <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (needsAuth) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Verify Mobile to Track Applications
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Enter your phone number and 6-digit OTP to view your applications,
            upload documents, and download certificates.
          </p>
          <Link
            href="/login?next=/dashboard"
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-900 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-950"
          >
            Login with Mobile OTP
          </Link>
        </div>
      </div>
    );
  }

  const actionNeededCount = requests.filter(
    (r) =>
      r.requestStatus === "CORRECTION_REQUIRED" ||
      r.requestStatus === "DRAFT" ||
      (r.documents || []).some((d) => d.verificationStatus === "REJECTED")
  ).length;
  const completedCount = requests.filter(
    (r) => r.requestStatus === "COMPLETED"
  ).length;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            My Applications
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Tap any application card below to view timeline, check uploaded
            documents, or upload missing files.
          </p>
        </div>

        <Link
          href="/"
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-blue-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-950"
        >
          + Apply for New Service
        </Link>
      </div>

      {/* Quick Summary Strip */}
      {!error && requests.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-center shadow-xs">
            <p className="text-xl font-bold text-slate-900">{requests.length}</p>
            <p className="text-xs font-medium text-slate-600">Total</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-center shadow-xs">
            <p className="text-xl font-bold text-amber-900">
              {actionNeededCount}
            </p>
            <p className="text-xs font-medium text-amber-800">Action Needed</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-center shadow-xs">
            <p className="text-xl font-bold text-emerald-900">
              {completedCount}
            </p>
            <p className="text-xs font-medium text-emerald-800">Completed</p>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-900"
        >
          ⚠ {error}
        </div>
      )}

      {!error && requests.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <p className="text-base font-semibold text-slate-800">
            You haven&apos;t applied for any services yet.
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Browse available certificates and forms to get started.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex min-h-12 items-center rounded-xl bg-blue-900 px-6 py-3 text-sm font-semibold text-white"
          >
            Browse Services
          </Link>
        </div>
      )}

      {/* Spacious Citizen Application Cards */}
      {!error && requests.length > 0 && (
        <div className="space-y-4">
          {requests.map((req) => {
            const latestApp = req.applicationRecords?.[0];
            const statusInfo = REQUEST_STATUS_EXPLANATION[req.requestStatus];
            const docsUploaded = (req.documents || []).length;
            const hasRejectedDoc = (req.documents || []).some(
              (d) => d.verificationStatus === "REJECTED"
            );

            return (
              <article
                key={req.id}
                className="citizen-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-md"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-500">
                        {shortRequestRef(req.id)}
                      </span>
                      <SourceBadge source={req.source} />
                      <RequestStatusBadge status={req.requestStatus} />
                    </div>
                    <h2 className="mt-2 text-lg font-bold text-slate-900">
                      {req.serviceVersion.service.name}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {statusInfo.summary}
                    </p>
                  </div>

                  <p className="text-xs font-medium text-slate-500 shrink-0">
                    Applied {formatIndianDate(req.createdAt)}
                  </p>
                </div>

                {(hasRejectedDoc || req.requestStatus === "CORRECTION_REQUIRED") && (
                  <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-900">
                    ⚠ A document was rejected or needs correction. Open this
                    application to re-upload.
                  </div>
                )}

                <footer className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span>
                      📎 <strong>{docsUploaded}</strong> document(s) uploaded
                    </span>
                    {latestApp && (
                      <span className="flex items-center gap-1.5">
                        <span>Portal:</span>
                        <ApplicationStatusBadge
                          status={latestApp.applicationStatus}
                        />
                      </span>
                    )}
                  </div>

                  <Link
                    href={`/requests/${req.id}`}
                    className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center rounded-xl bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-950"
                  >
                    Track Timeline &amp; Documents →
                  </Link>
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
