"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, getOwnerCategories } from "@/lib/api";
import type { OwnerServiceCategory } from "@/types";
import ServiceBuilderForm from "@/components/ServiceBuilderForm";

export default function NewOwnerServicePage() {
  const [categories, setCategories] = useState<OwnerServiceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getOwnerCategories()
      .then((res) => {
        if (active) {
          setCategories(res.data);
          setNeedsAuth(false);
        }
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
            err instanceof Error ? err.message : "Failed to load categories."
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

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Add New Service
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure service details, custom form fields, and required document
            rules.
          </p>
        </div>
        <Link
          href="/owner/services"
          className="text-sm font-semibold text-blue-800 hover:underline"
        >
          ← Back to Services
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          ⚠ {error}
        </div>
      )}

      <ServiceBuilderForm mode="create" categories={categories} />
    </div>
  );
}
