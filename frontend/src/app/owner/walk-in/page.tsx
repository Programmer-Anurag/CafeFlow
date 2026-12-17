"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ApiError,
  createWalkInRequest,
  getOwnerMe,
  getServices,
} from "@/lib/api";
import type { ServiceListItem } from "@/types";
import DynamicFormRenderer from "@/components/DynamicFormRenderer";

export default function WalkInRequestPage() {
  const router = useRouter();
  const [services, setServices] = useState<ServiceListItem[]>([]);
  const [selectedSlug, setSelectedSlug] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    Promise.allSettled([getOwnerMe(), getServices()])
      .then(([ownerRes, servicesRes]) => {
        if (!active) return;
        if (ownerRes.status === "rejected") {
          setNeedsAuth(true);
        }
        if (servicesRes.status === "fulfilled") {
          setServices(servicesRes.value.data);
          if (servicesRes.value.data[0]) {
            setSelectedSlug(servicesRes.value.data[0].slug);
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const selectedService = services.find((s) => s.slug === selectedSlug);
  const activeVersion = selectedService?.versions[0];

  const handleSubmitWalkIn = async (
    values: Record<string, unknown>,
    notes: string,
    isDraft: boolean
  ) => {
    setError(null);
    setServerErrors({});

    if (fullName.trim().length < 2) {
      setError("Customer full name is required (at least 2 characters).");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setError("Customer 10-digit mobile number is required.");
      return;
    }
    if (!selectedSlug) {
      setError("Please select a service.");
      return;
    }

    try {
      setSubmitting(true);
      const res = await createWalkInRequest({
        customer: {
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
        },
        serviceSlug: selectedSlug,
        isDraft,
        fields: values,
        notes: notes || undefined,
      });
      router.push(`/owner/requests/${res.data.id}`);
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
        setError("Failed to create walk-in request.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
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
            New Walk-In Customer Request
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Create a request directly at the counter. You can save as a draft if
            some details will be completed later.
          </p>
        </div>
        <Link
          href="/owner/dashboard"
          className="text-sm font-semibold text-blue-800 hover:underline"
        >
          ← Back to Queue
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

      {/* Customer & Service Selection Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-slate-900">
          1. Customer &amp; Service
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col">
            <label
              htmlFor="walkin-name"
              className="text-sm font-semibold text-slate-900"
            >
              Customer Full Name{" "}
              <span aria-hidden="true" className="text-rose-700">
                *
              </span>
            </label>
            <input
              id="walkin-name"
              type="text"
              autoComplete="name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
            />
          </div>

          <div className="flex flex-col">
            <label
              htmlFor="walkin-phone"
              className="text-sm font-semibold text-slate-900"
            >
              Customer Mobile Number{" "}
              <span aria-hidden="true" className="text-rose-700">
                *
              </span>
            </label>
            <input
              id="walkin-phone"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              required
              value={phone}
              onChange={(e) =>
                setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
              }
              className="mt-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
            />
          </div>

          <div className="flex flex-col">
            <label
              htmlFor="walkin-email"
              className="text-sm font-semibold text-slate-900"
            >
              Customer Email (Optional)
            </label>
            <input
              id="walkin-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
            />
          </div>

          <div className="flex flex-col">
            <label
              htmlFor="walkin-service"
              className="text-sm font-semibold text-slate-900"
            >
              Select Service{" "}
              <span aria-hidden="true" className="text-rose-700">
                *
              </span>
            </label>
            <select
              id="walkin-service"
              value={selectedSlug}
              onChange={(e) => {
                setSelectedSlug(e.target.value);
                setServerErrors({});
              }}
              className="mt-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
            >
              {services.map((s) => (
                <option key={s.id} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Dynamic Fields Card */}
      {activeVersion && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="mb-4 text-lg font-bold text-slate-900">
            2. Application Fields ({selectedService?.name})
          </h2>

          <DynamicFormRenderer
            key={activeVersion.id}
            fields={activeVersion.fields}
            allowDraft
            submitLabel="Create Request & Continue to Docs"
            draftLabel="Save as Draft"
            busy={submitting}
            serverErrors={serverErrors}
            onSubmit={handleSubmitWalkIn}
          />
        </section>
      )}
    </div>
  );
}
