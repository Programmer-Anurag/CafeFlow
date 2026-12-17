"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, getOwnerServiceById } from "@/lib/api";
import type { OwnerService } from "@/types";
import ServiceBuilderForm from "@/components/ServiceBuilderForm";

export default function NewServiceVersionPage() {
  const params = useParams<{ id: string }>();
  const serviceId = params.id;

  const [service, setService] = useState<OwnerService | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getOwnerServiceById(serviceId)
      .then((res) => {
        if (active) {
          setService(res.data);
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
            err instanceof Error ? err.message : "Failed to load service."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [serviceId]);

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

  if (!service) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
          <h1 className="text-lg font-bold">Service Not Found</h1>
          <p className="mt-1 text-sm">{error}</p>
          <Link
            href="/owner/services"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Back to Services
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
            Publish New Form Version
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Update fields or required documents for <strong>{service.name}</strong>.
          </p>
        </div>
        <Link
          href="/owner/services"
          className="text-sm font-semibold text-blue-800 hover:underline"
        >
          ← Back to Services
        </Link>
      </div>

      <ServiceBuilderForm mode="version" existingService={service} />
    </div>
  );
}
