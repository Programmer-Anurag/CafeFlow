"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, getOwnerRequests } from "@/lib/api";
import type {
  RequestSource,
  RequestStatus,
  ServiceRequestSummary,
} from "@/types";
import {
  ApplicationStatusBadge,
  RequestStatusBadge,
  SourceBadge,
} from "@/components/StatusBadge";

const ALL_STATUSES: RequestStatus[] = [
  "DRAFT",
  "CREATED",
  "UNDER_REVIEW",
  "CORRECTION_REQUIRED",
  "READY_FOR_APPLICATION",
  "COMPLETED",
  "CANCELLED",
];

export default function OwnerDashboardPage() {
  const [requests, setRequests] = useState<ServiceRequestSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState<RequestStatus | "">("");
  const [sourceFilter, setSourceFilter] = useState<RequestSource | "">("");
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getOwnerRequests({
      status: statusFilter,
      source: sourceFilter,
      search: appliedSearch,
      page,
      limit: 15,
    })
      .then((res) => {
        if (!active) return;
        setRequests(res.data);
        setTotal(res.total);
        setTotalPages(Math.max(1, res.totalPages));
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
            err instanceof Error ? err.message : "Failed to load owner queue."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [statusFilter, sourceFilter, appliedSearch, page]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  if (needsAuth) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">
            Owner Login Required
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Sign in with your cyber cafe operator credentials to access the
            management dashboard.
          </p>
          <Link
            href="/owner/login"
            className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white"
          >
            Go to Owner Login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Owner Management Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review online and walk-in requests, verify documents, and manage
            workflow statuses.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/owner/services"
            className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Manage Services
          </Link>
          <Link
            href="/owner/walk-in"
            className="inline-flex min-h-12 items-center rounded-xl bg-blue-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-950"
          >
            + New Walk-In Request
          </Link>
        </div>
      </div>

      {/* Filters */}
      <search className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <form
          onSubmit={handleSearchSubmit}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="flex flex-col">
            <label
              htmlFor="owner-search"
              className="text-xs font-semibold text-slate-700"
            >
              Search Name, Phone, or ID
            </label>
            <input
              id="owner-search"
              type="search"
              placeholder="e.g. 9876543210 or Rahul"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
          </div>

          <div className="flex flex-col">
            <label
              htmlFor="owner-status-filter"
              className="text-xs font-semibold text-slate-700"
            >
              Request Status
            </label>
            <select
              id="owner-status-filter"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value as RequestStatus | "");
              }}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            >
              <option value="">All Statuses</option>
              {ALL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col">
            <label
              htmlFor="owner-source-filter"
              className="text-xs font-semibold text-slate-700"
            >
              Source
            </label>
            <select
              id="owner-source-filter"
              value={sourceFilter}
              onChange={(e) => {
                setPage(1);
                setSourceFilter(e.target.value as RequestSource | "");
              }}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            >
              <option value="">All Sources</option>
              <option value="ONLINE">Online</option>
              <option value="WALK_IN">Walk-In</option>
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="min-h-12 flex-1 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Apply Filters
            </button>
            {(statusFilter || sourceFilter || appliedSearch) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("");
                  setSourceFilter("");
                  setSearchInput("");
                  setAppliedSearch("");
                  setPage(1);
                }}
                className="min-h-12 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Reset
              </button>
            )}
          </div>
        </form>
      </search>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-900"
        >
          ⚠ {error}
        </div>
      )}

      {/* Results Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="owner-queue-caption"
        className="table-wrapper rounded-2xl border border-slate-200 bg-white shadow-xs"
      >
        <table className="responsive-table text-left text-sm">
          <caption id="owner-queue-caption" className="visually-hidden">
            Customer service requests queue ({total} total)
          </caption>
          <thead className="bg-slate-100 text-xs font-bold uppercase tracking-wide text-slate-700">
            <tr>
              <th scope="col" className="px-4 py-3.5">
                Customer
              </th>
              <th scope="col" className="px-4 py-3.5">
                Service
              </th>
              <th scope="col" className="px-4 py-3.5">
                Source
              </th>
              <th scope="col" className="px-4 py-3.5">
                Status
              </th>
              <th scope="col" className="px-4 py-3.5">
                Portal
              </th>
              <th scope="col" className="px-4 py-3.5">
                Docs
              </th>
              <th scope="col" className="px-4 py-3.5">
                Created
              </th>
              <th scope="col" className="px-4 py-3.5">
                Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                  Loading requests...
                </td>
              </tr>
            ) : requests.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                  No requests match your current filters.
                </td>
              </tr>
            ) : (
              requests.map((req) => {
                const latestApp = req.applicationRecords?.[0];
                return (
                  <tr key={req.id} className="hover:bg-slate-50/70">
                    <th scope="row" className="px-4 py-3.5 font-semibold text-slate-900">
                      <div>{req.customer?.fullName || "Unknown"}</div>
                      <div className="font-mono text-xs font-normal text-slate-500">
                        {req.customer?.phone}
                      </div>
                    </th>
                    <td data-label="Service" className="px-4 py-3.5 text-slate-800">
                      <div className="font-medium">
                        {req.serviceVersion.service.name}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        #{req.id.slice(0, 8)}
                      </div>
                    </td>
                    <td data-label="Source" className="px-4 py-3.5">
                      <SourceBadge source={req.source} />
                    </td>
                    <td data-label="Status" className="px-4 py-3.5">
                      <RequestStatusBadge status={req.requestStatus} />
                    </td>
                    <td data-label="Portal" className="px-4 py-3.5">
                      {latestApp ? (
                        <ApplicationStatusBadge
                          status={latestApp.applicationStatus}
                        />
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td data-label="Docs" className="px-4 py-3.5 text-slate-700">
                      {req._count?.documents ?? 0}
                    </td>
                    <td data-label="Created" className="px-4 py-3.5 text-xs text-slate-600">
                      {new Date(req.createdAt).toLocaleDateString()}
                    </td>
                    <td data-label="Action" className="px-4 py-3.5">
                      <Link
                        href={`/owner/requests/${req.id}`}
                        className="inline-flex min-h-9 items-center rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Review
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <p>
            Showing <strong>{requests.length}</strong> of{" "}
            <strong>{total}</strong> request(s)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <span className="text-xs font-medium">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
