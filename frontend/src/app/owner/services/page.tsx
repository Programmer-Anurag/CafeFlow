"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import {
  ApiError,
  createOwnerCategory,
  getOwnerCategories,
  getOwnerServices,
  toggleOwnerServiceStatus,
} from "@/lib/api";
import type { OwnerService, OwnerServiceCategory } from "@/types";

export default function OwnerServicesPage() {
  const [services, setServices] = useState<OwnerService[]>([]);
  const [categories, setCategories] = useState<OwnerServiceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const catDialogRef = useRef<HTMLDialogElement>(null);
  const catTitleId = useId();
  const [newCatName, setNewCatName] = useState("");
  const [catError, setCatError] = useState<string | null>(null);
  const [savingCat, setSavingCat] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([getOwnerServices(), getOwnerCategories()])
      .then(([svcRes, catRes]) => {
        if (!active) return;
        setServices(svcRes.data);
        setCategories(catRes.data);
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
            err instanceof Error ? err.message : "Failed to load services."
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

  const handleToggleStatus = async (service: OwnerService) => {
    setError(null);
    setStatusMsg(null);
    try {
      setTogglingId(service.id);
      const res = await toggleOwnerServiceStatus(
        service.id,
        !service.isActive
      );
      setServices((prev) =>
        prev.map((s) =>
          s.id === service.id ? { ...s, isActive: res.data.isActive } : s
        )
      );
      setStatusMsg(
        `${service.name} is now ${res.data.isActive ? "Active" : "Inactive"}.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update service status."
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatError(null);
    if (newCatName.trim().length < 2) {
      setCatError("Category name must be at least 2 characters.");
      return;
    }

    try {
      setSavingCat(true);
      const res = await createOwnerCategory({ name: newCatName.trim() });
      setCategories((prev) => [...prev, res.data]);
      setNewCatName("");
      setStatusMsg(`Category "${res.data.name}" created.`);
      catDialogRef.current?.close();
    } catch (err) {
      setCatError(
        err instanceof ApiError ? err.message : "Failed to create category."
      );
    } finally {
      setSavingCat(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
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
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Manage Services &amp; Forms
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Add new services, configure dynamic form fields, set document upload
            rules, or publish updated versions.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => {
              setCatError(null);
              catDialogRef.current?.showModal();
            }}
            className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            + Add Category
          </button>
          <Link
            href="/owner/services/new"
            className="inline-flex min-h-12 items-center rounded-xl bg-blue-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-950"
          >
            + Add New Service
          </Link>
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
        >
          ✓ {statusMsg}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          ⚠ {error}
        </div>
      )}

      {/* Categories Strip */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">
          Service Categories ({categories.length})
        </h2>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {categories.map((cat) => (
            <span
              key={cat.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-800"
            >
              <span>{cat.name}</span>
              {cat._count && (
                <span className="text-slate-500">
                  ({cat._count.services})
                </span>
              )}
            </span>
          ))}
        </div>
      </section>

      {/* Services List */}
      <div className="grid gap-4 sm:grid-cols-2">
        {services.map((service) => {
          const published = service.versions.find((v) => v.isPublished);
          const latest = service.versions[0];
          const totalRequests = service.versions.reduce(
            (sum, v) => sum + (v._count?.requests ?? 0),
            0
          );

          return (
            <article
              key={service.id}
              className="citizen-card flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-900 border border-blue-200">
                    {service.category.name}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                      service.isActive
                        ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-300"
                    }`}
                  >
                    {service.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <h3 className="mt-3 text-lg font-bold text-slate-900">
                  {service.name}
                </h3>
                <p className="mt-1 font-mono text-xs text-slate-500">
                  /{service.slug}
                </p>
                {service.description && (
                  <p className="mt-2 text-sm text-slate-600">
                    {service.description}
                  </p>
                )}

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-center text-xs">
                  <div>
                    <p className="font-bold text-slate-900">
                      {published
                        ? `v${published.versionNumber}`
                        : `v${latest?.versionNumber ?? 0} (Draft)`}
                    </p>
                    <p className="text-slate-500">Published</p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-900">
                      {latest?.fields.length ?? 0}
                    </p>
                    <p className="text-slate-500">Fields</p>
                  </div>
                  <div>
                    <p className="font-bold text-slate-900">
                      {latest?.documentRequirements.length ?? 0}
                    </p>
                    <p className="text-slate-500">Doc Rules</p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Total requests submitted: <strong>{totalRequests}</strong>
                </p>
              </div>

              <footer className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <Link
                  href={`/owner/services/${service.id}/new-version`}
                  className="inline-flex min-h-10 flex-1 items-center justify-center rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Edit / New Version
                </Link>
                <button
                  type="button"
                  disabled={togglingId === service.id}
                  onClick={() => handleToggleStatus(service)}
                  className="min-h-10 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  {service.isActive ? "Deactivate" : "Activate"}
                </button>
              </footer>
            </article>
          );
        })}
      </div>

      {/* Add Category Modal */}
      <dialog
        ref={catDialogRef}
        aria-labelledby={catTitleId}
        onClose={() => {
          if (catDialogRef.current) catDialogRef.current.returnValue = "";
        }}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <h1 id={catTitleId} className="text-lg font-bold text-slate-900">
          Add Service Category
        </h1>
        {catError && (
          <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">
            ⚠ {catError}
          </p>
        )}
        <form onSubmit={handleAddCategory} className="mt-4 space-y-4">
          <div className="flex flex-col">
            <label
              htmlFor="cat-name-input"
              className="text-xs font-semibold text-slate-800"
            >
              Category Name *
            </label>
            <input
              id="cat-name-input"
              type="text"
              required
              minLength={2}
              placeholder="e.g. Scholarships"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="mt-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => catDialogRef.current?.close("cancel")}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCat}
              className="min-h-10 rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
            >
              {savingCat ? "Adding..." : "Create Category"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
