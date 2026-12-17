"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getServices } from "@/lib/api";
import type { ServiceListItem } from "@/types";

export default function HomePage() {
  const [services, setServices] = useState<ServiceListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");

  useEffect(() => {
    let active = true;
    getServices()
      .then((res) => {
        if (active) setServices(res.data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load services right now. Please try again."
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

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of services) {
      map.set(s.category.slug, s.category.name);
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [services]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services.filter((s) => {
      if (selectedCategory !== "ALL" && s.category.slug !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.description || "").toLowerCase().includes(q) ||
        s.category.name.toLowerCase().includes(q)
      );
    });
  }, [services, searchQuery, selectedCategory]);

  return (
    <div>
      {/* Friendly Hero */}
      <section className="border-b border-slate-200 bg-gradient-to-br from-blue-950 via-blue-900 to-slate-900 text-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
          <div className="max-w-2xl">
            <span className="inline-flex items-center rounded-full bg-blue-800/70 px-3 py-1 text-xs font-semibold tracking-wide text-blue-100 ring-1 ring-blue-400/30">
              Uttar Pradesh Citizen Services Center
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-4xl">
              Apply for Certificates &amp; Online Forms Easily
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-blue-100 sm:text-base">
              Apply from your phone without waiting in line, or visit our cyber
              cafe counter. Upload your documents safely and track every step
              until your certificate is ready.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <a
                href="#services-catalog"
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-white px-5 py-3 text-sm font-bold text-blue-950 shadow-sm hover:bg-blue-50"
              >
                Choose a Service Below ↓
              </a>
              <Link
                href="/dashboard"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-blue-400/40 bg-blue-900/50 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800/60"
              >
                Track My Application
              </Link>
            </div>
          </div>

          {/* Simple 3-step explainer */}
          <ol className="mt-8 grid gap-3 sm:grid-cols-3">
            <li className="flex items-start gap-3 rounded-xl bg-white/10 p-3.5 backdrop-blur-xs">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-blue-950">
                1
              </span>
              <div>
                <p className="text-sm font-bold">Select Service</p>
                <p className="text-xs text-blue-100">
                  See exactly which documents are needed before starting.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl bg-white/10 p-3.5 backdrop-blur-xs">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-blue-950">
                2
              </span>
              <div>
                <p className="text-sm font-bold">Verify Phone &amp; Fill Form</p>
                <p className="text-xs text-blue-100">
                  Quick 6-digit OTP login—no password to remember.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl bg-white/10 p-3.5 backdrop-blur-xs">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-blue-950">
                3
              </span>
              <div>
                <p className="text-sm font-bold">Upload Docs &amp; Track</p>
                <p className="text-xs text-blue-100">
                  Upload photos/PDFs from mobile and watch live progress.
                </p>
              </div>
            </li>
          </ol>
        </div>
      </section>

      {/* Catalog Section */}
      <section
        id="services-catalog"
        className="mx-auto max-w-6xl px-4 py-8 sm:py-10"
        aria-labelledby="catalog-heading"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="catalog-heading"
              className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl"
            >
              Services You Can Apply For
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Tap any service to check required documents and start your
              application.
            </p>
          </div>

          <search className="w-full sm:w-auto">
            <form
              onSubmit={(e) => e.preventDefault()}
              className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
            >
              <div className="flex flex-col">
                <label htmlFor="service-search" className="visually-hidden">
                  Search services
                </label>
                <input
                  id="service-search"
                  type="search"
                  placeholder="Search (e.g. Income, Caste)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 sm:w-64"
                />
              </div>

              {categories.length > 1 && (
                <div className="flex flex-col">
                  <label htmlFor="category-filter" className="visually-hidden">
                    Filter by category
                  </label>
                  <select
                    id="category-filter"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  >
                    <option value="ALL">All Categories</option>
                    {categories.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </form>
          </search>
        </div>

        {loading && (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
              />
            ))}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900"
          >
            <p className="font-bold">Could not load services</p>
            <p className="mt-1">{error}</p>
          </div>
        )}

        {!loading && !error && filteredServices.length === 0 && (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-base font-semibold text-slate-800">
              No matching services found
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Try clearing your search box to see all available services.
            </p>
          </div>
        )}

        {!loading && !error && filteredServices.length > 0 && (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredServices.map((service) => {
              const version = service.versions[0];
              const reqDocs =
                version?.documentRequirements.filter((d) => d.isRequired) ?? [];

              return (
                <article
                  key={service.id}
                  className="citizen-card flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs transition-shadow hover:shadow-md"
                >
                  <div>
                    <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-900 border border-blue-200">
                      {service.category.name}
                    </span>

                    <h3 className="mt-3 text-lg font-bold text-slate-900">
                      {service.name}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                      {service.description ||
                        "Assisted online application and document verification."}
                    </p>

                    {reqDocs.length > 0 && (
                      <div className="mt-4 rounded-xl bg-slate-50 p-3 border border-slate-100">
                        <p className="text-xs font-bold text-slate-800">
                          Documents you will need:
                        </p>
                        <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                          {reqDocs.map((d) => (
                            <li key={d.documentKey} className="flex gap-1.5">
                              <span aria-hidden="true" className="text-blue-800">
                                ✓
                              </span>
                              <span>{d.label}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <footer className="mt-5 pt-3">
                    <Link
                      href={`/services/${service.slug}`}
                      className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-900 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-950"
                    >
                      Apply Now →
                    </Link>
                  </footer>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
