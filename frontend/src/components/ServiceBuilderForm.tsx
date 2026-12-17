"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import {
  ApiError,
  createOwnerCategory,
  createOwnerService,
  createOwnerServiceVersion,
} from "@/lib/api";
import type {
  DocumentRequirementInput,
  FieldType,
  OwnerService,
  OwnerServiceCategory,
  ServiceFieldInput,
} from "@/types";

const FIELD_TYPES: { value: FieldType; label: string }[] = [
  { value: "TEXT", label: "Short Text" },
  { value: "TEXTAREA", label: "Long Text / Address" },
  { value: "NUMBER", label: "Number" },
  { value: "DATE", label: "Date" },
  { value: "PHONE", label: "Mobile Number (10-digit)" },
  { value: "EMAIL", label: "Email Address" },
  { value: "SELECT", label: "Dropdown (Select)" },
  { value: "RADIO", label: "Radio Choices" },
  { value: "CHECKBOX", label: "Checkbox (Yes/No or Multi)" },
];

const MIME_CHOICES = [
  { mime: "application/pdf", label: "PDF" },
  { mime: "image/jpeg", label: "JPG Photo" },
  { mime: "image/png", label: "PNG Photo" },
];

function slugify(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function keyify(str: string): string {
  const cleaned = str
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) return "";
  return /^[a-z]/.test(cleaned) ? cleaned : `f_${cleaned}`;
}

interface EditableFieldRow {
  uid: string;
  label: string;
  fieldKey: string;
  keyLocked: boolean;
  fieldType: FieldType;
  isRequired: boolean;
  optionsText: string;
  minLength: string;
  maxLength: string;
  min: string;
  max: string;
}

interface EditableDocRow {
  uid: string;
  label: string;
  documentKey: string;
  keyLocked: boolean;
  description: string;
  isRequired: boolean;
  allowedMimeTypes: string[];
  maxSizeKb: number;
  maxFileCount: number;
}

interface ServiceBuilderFormProps {
  mode: "create" | "version";
  categories?: OwnerServiceCategory[];
  existingService?: OwnerService;
}

function optionsToText(options: unknown): string {
  if (!Array.isArray(options)) return "";
  return options
    .map((o) => {
      if (typeof o === "string") return o;
      if (o && typeof o === "object" && "label" in o) {
        return String((o as { label: unknown }).label);
      }
      if (o && typeof o === "object" && "value" in o) {
        return String((o as { value: unknown }).value);
      }
      return "";
    })
    .filter(Boolean)
    .join(", ");
}

export default function ServiceBuilderForm({
  mode,
  categories: initialCategories = [],
  existingService,
}: ServiceBuilderFormProps) {
  const router = useRouter();
  const latestVersion = existingService?.versions[0];

  const [categories, setCategories] =
    useState<OwnerServiceCategory[]>(initialCategories);
  const [name, setName] = useState(existingService?.name || "");
  const [slug, setSlug] = useState(existingService?.slug || "");
  const [slugEdited, setSlugEdited] = useState(Boolean(existingService));
  const [categoryId, setCategoryId] = useState(
    existingService?.categoryId || initialCategories[0]?.id || ""
  );
  const [description, setDescription] = useState(
    existingService?.description || ""
  );
  const [notes, setNotes] = useState("");
  const [isPublished, setIsPublished] = useState(true);

  const [fields, setFields] = useState<EditableFieldRow[]>(() => {
    if (latestVersion && latestVersion.fields.length > 0) {
      return latestVersion.fields.map((f, idx) => ({
        uid: `field-${idx}-${f.fieldKey}`,
        label: f.label,
        fieldKey: f.fieldKey,
        keyLocked: true,
        fieldType: f.fieldType,
        isRequired: f.isRequired,
        optionsText: optionsToText(f.options),
        minLength:
          f.validationRules?.minLength !== undefined
            ? String(f.validationRules.minLength)
            : "",
        maxLength:
          f.validationRules?.maxLength !== undefined
            ? String(f.validationRules.maxLength)
            : "",
        min:
          f.validationRules?.min !== undefined
            ? String(f.validationRules.min)
            : "",
        max:
          f.validationRules?.max !== undefined
            ? String(f.validationRules.max)
            : "",
      }));
    }

    return [
      {
        uid: "field-default-1",
        label: "Applicant Full Name",
        fieldKey: "applicant_name",
        keyLocked: true,
        fieldType: "TEXT",
        isRequired: true,
        optionsText: "",
        minLength: "2",
        maxLength: "",
        min: "",
        max: "",
      },
    ];
  });

  const [docs, setDocs] = useState<EditableDocRow[]>(() => {
    if (latestVersion && latestVersion.documentRequirements.length > 0) {
      return latestVersion.documentRequirements.map((d, idx) => ({
        uid: `doc-${idx}-${d.documentKey}`,
        label: d.label,
        documentKey: d.documentKey,
        keyLocked: true,
        description: d.description || "",
        isRequired: d.isRequired,
        allowedMimeTypes:
          d.allowedMimeTypes.length > 0
            ? d.allowedMimeTypes
            : ["application/pdf", "image/jpeg", "image/png"],
        maxSizeKb: Math.max(10, Math.round(d.maxSizeBytes / 1024)),
        maxFileCount: d.maxFileCount || 1,
      }));
    }

    return [
      {
        uid: "doc-default-1",
        label: "Aadhaar Card",
        documentKey: "aadhaar_card",
        keyLocked: true,
        description: "",
        isRequired: true,
        allowedMimeTypes: ["application/pdf", "image/jpeg", "image/png"],
        maxSizeKb: 2048,
        maxFileCount: 1,
      },
    ];
  });

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add Category native <dialog>
  const catDialogRef = useRef<HTMLDialogElement>(null);
  const catTitleId = useId();
  const [newCatName, setNewCatName] = useState("");
  const [catError, setCatError] = useState<string | null>(null);
  const [savingCat, setSavingCat] = useState(false);

  const handleCreateCategory = async (e: React.FormEvent) => {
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
      setCategoryId(res.data.id);
      setNewCatName("");
      catDialogRef.current?.close();
    } catch (err) {
      setCatError(
        err instanceof ApiError ? err.message : "Failed to create category."
      );
    } finally {
      setSavingCat(false);
    }
  };

  const addField = () => {
    const num = fields.length + 1;
    setFields((prev) => [
      ...prev,
      {
        uid: `field-${Date.now()}-${num}`,
        label: "",
        fieldKey: `field_${num}`,
        keyLocked: false,
        fieldType: "TEXT",
        isRequired: true,
        optionsText: "",
        minLength: "",
        maxLength: "",
        min: "",
        max: "",
      },
    ]);
  };

  const updateField = (uid: string, patch: Partial<EditableFieldRow>) => {
    setFields((prev) =>
      prev.map((f) => {
        if (f.uid !== uid) return f;
        const next = { ...f, ...patch };
        if (patch.label !== undefined && !f.keyLocked) {
          const autoKey = keyify(patch.label);
          if (autoKey) next.fieldKey = autoKey;
        }
        return next;
      })
    );
  };

  const moveField = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item!);
      return copy;
    });
  };

  const removeField = (uid: string) => {
    setFields((prev) => prev.filter((f) => f.uid !== uid));
  };

  const addDoc = () => {
    const num = docs.length + 1;
    setDocs((prev) => [
      ...prev,
      {
        uid: `doc-${Date.now()}-${num}`,
        label: "",
        documentKey: `document_${num}`,
        keyLocked: false,
        description: "",
        isRequired: true,
        allowedMimeTypes: ["application/pdf", "image/jpeg", "image/png"],
        maxSizeKb: 2048,
        maxFileCount: 1,
      },
    ]);
  };

  const updateDoc = (uid: string, patch: Partial<EditableDocRow>) => {
    setDocs((prev) =>
      prev.map((d) => {
        if (d.uid !== uid) return d;
        const next = { ...d, ...patch };
        if (patch.label !== undefined && !d.keyLocked) {
          const autoKey = keyify(patch.label);
          if (autoKey) next.documentKey = autoKey;
        }
        return next;
      })
    );
  };

  const toggleDocMime = (uid: string, mime: string) => {
    setDocs((prev) =>
      prev.map((d) => {
        if (d.uid !== uid) return d;
        const exists = d.allowedMimeTypes.includes(mime);
        const nextMimes = exists
          ? d.allowedMimeTypes.filter((m) => m !== mime)
          : [...d.allowedMimeTypes, mime];
        return { ...d, allowedMimeTypes: nextMimes };
      })
    );
  };

  const removeDoc = (uid: string) => {
    setDocs((prev) => prev.filter((d) => d.uid !== uid));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === "create") {
      if (name.trim().length < 2) {
        setError("Service name is required.");
        return;
      }
      if (!categoryId) {
        setError("Please select or create a category.");
        return;
      }
    }

    if (fields.length === 0) {
      setError("Add at least one form field.");
      return;
    }

    const mappedFields: ServiceFieldInput[] = fields.map((f, idx) => {
      const options = f.optionsText
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const validationRules: Record<string, number> = {};
      if (f.minLength !== "") validationRules.minLength = Number(f.minLength);
      if (f.maxLength !== "") validationRules.maxLength = Number(f.maxLength);
      if (f.min !== "") validationRules.min = Number(f.min);
      if (f.max !== "") validationRules.max = Number(f.max);

      return {
        fieldKey: f.fieldKey.trim().toLowerCase(),
        label: f.label.trim(),
        fieldType: f.fieldType,
        isRequired: f.isRequired,
        options:
          f.fieldType === "SELECT" ||
          f.fieldType === "RADIO" ||
          (f.fieldType === "CHECKBOX" && options.length > 0)
            ? options
            : null,
        validationRules:
          Object.keys(validationRules).length > 0 ? validationRules : null,
        displayOrder: idx + 1,
      };
    });

    const mappedDocs: DocumentRequirementInput[] = docs.map((d) => ({
      documentKey: d.documentKey.trim().toLowerCase(),
      label: d.label.trim(),
      description: d.description.trim() || null,
      isRequired: d.isRequired,
      allowedMimeTypes: d.allowedMimeTypes,
      maxSizeBytes: Math.max(1024, Math.round(d.maxSizeKb * 1024)),
      maxFileCount: d.maxFileCount,
    }));

    try {
      setBusy(true);
      if (mode === "create") {
        await createOwnerService({
          name: name.trim(),
          slug: slug.trim() || undefined,
          categoryId,
          description: description.trim() || undefined,
          isActive: true,
          notes: notes.trim() || undefined,
          isPublished,
          fields: mappedFields,
          documentRequirements: mappedDocs,
        });
      } else if (existingService) {
        await createOwnerServiceVersion(existingService.id, {
          notes: notes.trim() || undefined,
          isPublished,
          fields: mappedFields,
          documentRequirements: mappedDocs,
        });
      }

      router.push("/owner/services");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to save service."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          ⚠ {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Basic Service Info */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <h2 className="text-lg font-bold text-slate-900">
            1. Service Information
          </h2>

          {mode === "create" ? (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col sm:col-span-2">
                <label
                  htmlFor="service-name"
                  className="text-sm font-semibold text-slate-900"
                >
                  Service Name *
                </label>
                <input
                  id="service-name"
                  type="text"
                  required
                  placeholder="e.g. Domicile Certificate (निवास प्रमाण पत्र)"
                  value={name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setName(val);
                    if (!slugEdited) {
                      setSlug(slugify(val));
                    }
                  }}
                  className="mt-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                />
              </div>

              <div className="flex flex-col">
                <label
                  htmlFor="service-slug"
                  className="text-sm font-semibold text-slate-900"
                >
                  URL Slug *
                </label>
                <input
                  id="service-slug"
                  type="text"
                  required
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  placeholder="e.g. domicile-certificate"
                  value={slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setSlug(e.target.value.toLowerCase());
                  }}
                  className="mt-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900"
                />
              </div>

              <div className="flex flex-col">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="service-category"
                    className="text-sm font-semibold text-slate-900"
                  >
                    Category *
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCatError(null);
                      catDialogRef.current?.showModal();
                    }}
                    className="text-xs font-bold text-blue-800 hover:underline"
                  >
                    + New Category
                  </button>
                </div>
                <select
                  id="service-category"
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="mt-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                >
                  <option value="">-- Select category --</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col sm:col-span-2">
                <label
                  htmlFor="service-desc"
                  className="text-sm font-semibold text-slate-900"
                >
                  Short Description (Shown to Citizens)
                </label>
                <textarea
                  id="service-desc"
                  rows={2}
                  maxLength={500}
                  placeholder="Briefly explain what this service is for..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
                />
              </div>
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
              <p className="font-bold text-slate-900">
                {existingService?.name}
              </p>
              <p className="text-xs text-slate-600">
                Publishing a new version will keep existing customer requests
                tied to their original version (v
                {latestVersion?.versionNumber ?? 1}).
              </p>
            </div>
          )}

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col">
              <label
                htmlFor="version-notes"
                className="text-sm font-semibold text-slate-900"
              >
                Version Notes (Internal)
              </label>
              <input
                id="version-notes"
                type="text"
                maxLength={500}
                placeholder="e.g. Updated required documents for 2026"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900"
              />
            </div>

            <div className="flex items-end">
              <label className="inline-flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-900">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                  className="h-5 w-5 rounded"
                />
                <span>Publish immediately for citizens</span>
              </label>
            </div>
          </div>
        </section>

        {/* Section 2: Dynamic Form Fields */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                2. Application Form Fields ({fields.length})
              </h2>
              <p className="text-xs text-slate-600">
                Add the questions customers need to fill out for this service.
              </p>
            </div>

            <button
              type="button"
              onClick={addField}
              className="min-h-11 rounded-xl bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              + Add Form Field
            </button>
          </div>

          <div className="mt-4 space-y-4">
            {fields.map((field, idx) => {
              const needsOptions =
                field.fieldType === "SELECT" ||
                field.fieldType === "RADIO" ||
                field.fieldType === "CHECKBOX";
              const isTextLike =
                field.fieldType === "TEXT" || field.fieldType === "TEXTAREA";
              const isNumberLike = field.fieldType === "NUMBER";

              return (
                <fieldset
                  key={field.uid}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <legend className="px-2 text-xs font-bold uppercase tracking-wide text-slate-700">
                    Field #{idx + 1}
                  </legend>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="flex flex-col sm:col-span-2">
                      <label
                        htmlFor={`${field.uid}-label`}
                        className="text-xs font-semibold text-slate-800"
                      >
                        Field Label *
                      </label>
                      <input
                        id={`${field.uid}-label`}
                        type="text"
                        required
                        placeholder="e.g. Father / Husband Name"
                        value={field.label}
                        onChange={(e) =>
                          updateField(field.uid, { label: e.target.value })
                        }
                        className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>

                    <div className="flex flex-col">
                      <label
                        htmlFor={`${field.uid}-key`}
                        className="text-xs font-semibold text-slate-800"
                      >
                        Field Key *
                      </label>
                      <input
                        id={`${field.uid}-key`}
                        type="text"
                        required
                        pattern="[a-z][a-z0-9_]{0,63}"
                        value={field.fieldKey}
                        onChange={(e) =>
                          updateField(field.uid, {
                            keyLocked: true,
                            fieldKey: e.target.value.toLowerCase(),
                          })
                        }
                        className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                      />
                    </div>

                    <div className="flex flex-col">
                      <label
                        htmlFor={`${field.uid}-type`}
                        className="text-xs font-semibold text-slate-800"
                      >
                        Field Type
                      </label>
                      <select
                        id={`${field.uid}-type`}
                        value={field.fieldType}
                        onChange={(e) =>
                          updateField(field.uid, {
                            fieldType: e.target.value as FieldType,
                          })
                        }
                        className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        {FIELD_TYPES.map((ft) => (
                          <option key={ft.value} value={ft.value}>
                            {ft.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end">
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={field.isRequired}
                          onChange={(e) =>
                            updateField(field.uid, {
                              isRequired: e.target.checked,
                            })
                          }
                          className="h-4 w-4 rounded"
                        />
                        <span>Required field</span>
                      </label>
                    </div>

                    <div className="flex items-end justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveField(idx, -1)}
                        className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                      >
                        ↑ Up
                      </button>
                      <button
                        type="button"
                        disabled={idx === fields.length - 1}
                        onClick={() => moveField(idx, 1)}
                        className="min-h-10 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                      >
                        ↓ Down
                      </button>
                      <button
                        type="button"
                        disabled={fields.length <= 1}
                        onClick={() => removeField(field.uid)}
                        className="min-h-10 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-40"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {needsOptions && (
                    <div className="mt-3 flex flex-col">
                      <label
                        htmlFor={`${field.uid}-options`}
                        className="text-xs font-semibold text-slate-800"
                      >
                        Choices (comma-separated){" "}
                        {field.fieldType !== "CHECKBOX" && "*"}
                      </label>
                      <input
                        id={`${field.uid}-options`}
                        type="text"
                        required={field.fieldType !== "CHECKBOX"}
                        placeholder="e.g. General, OBC, SC, ST"
                        value={field.optionsText}
                        onChange={(e) =>
                          updateField(field.uid, {
                            optionsText: e.target.value,
                          })
                        }
                        className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>
                  )}

                  {(isTextLike || isNumberLike) && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {isTextLike ? (
                        <>
                          <div className="flex flex-col">
                            <label
                              htmlFor={`${field.uid}-minlen`}
                              className="text-xs font-medium text-slate-700"
                            >
                              Min Characters (Optional)
                            </label>
                            <input
                              id={`${field.uid}-minlen`}
                              type="number"
                              min={0}
                              value={field.minLength}
                              onChange={(e) =>
                                updateField(field.uid, {
                                  minLength: e.target.value,
                                })
                              }
                              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                            />
                          </div>
                          <div className="flex flex-col">
                            <label
                              htmlFor={`${field.uid}-maxlen`}
                              className="text-xs font-medium text-slate-700"
                            >
                              Max Characters (Optional)
                            </label>
                            <input
                              id={`${field.uid}-maxlen`}
                              type="number"
                              min={1}
                              value={field.maxLength}
                              onChange={(e) =>
                                updateField(field.uid, {
                                  maxLength: e.target.value,
                                })
                              }
                              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex flex-col">
                            <label
                              htmlFor={`${field.uid}-min`}
                              className="text-xs font-medium text-slate-700"
                            >
                              Minimum Value (Optional)
                            </label>
                            <input
                              id={`${field.uid}-min`}
                              type="number"
                              value={field.min}
                              onChange={(e) =>
                                updateField(field.uid, { min: e.target.value })
                              }
                              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                            />
                          </div>
                          <div className="flex flex-col">
                            <label
                              htmlFor={`${field.uid}-max`}
                              className="text-xs font-medium text-slate-700"
                            >
                              Maximum Value (Optional)
                            </label>
                            <input
                              id={`${field.uid}-max`}
                              type="number"
                              value={field.max}
                              onChange={(e) =>
                                updateField(field.uid, { max: e.target.value })
                              }
                              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </fieldset>
              );
            })}
          </div>
        </section>

        {/* Section 3: Required Documents */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                3. Required Documents ({docs.length})
              </h2>
              <p className="text-xs text-slate-600">
                Define which documents citizens must upload and their allowed
                formats and sizes.
              </p>
            </div>

            <button
              type="button"
              onClick={addDoc}
              className="min-h-11 rounded-xl bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              + Add Document Rule
            </button>
          </div>

          {docs.length === 0 ? (
            <p className="mt-4 text-sm italic text-slate-500">
              No document upload requirements added. Click &ldquo;+ Add Document
              Rule&rdquo; if citizens should upload files.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              {docs.map((doc, idx) => (
                <fieldset
                  key={doc.uid}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                >
                  <legend className="px-2 text-xs font-bold uppercase tracking-wide text-slate-700">
                    Document #{idx + 1}
                  </legend>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="flex flex-col sm:col-span-2">
                      <label
                        htmlFor={`${doc.uid}-label`}
                        className="text-xs font-semibold text-slate-800"
                      >
                        Document Name *
                      </label>
                      <input
                        id={`${doc.uid}-label`}
                        type="text"
                        required
                        placeholder="e.g. Passport Size Photo"
                        value={doc.label}
                        onChange={(e) =>
                          updateDoc(doc.uid, { label: e.target.value })
                        }
                        className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>

                    <div className="flex flex-col">
                      <label
                        htmlFor={`${doc.uid}-key`}
                        className="text-xs font-semibold text-slate-800"
                      >
                        Document Key *
                      </label>
                      <input
                        id={`${doc.uid}-key`}
                        type="text"
                        required
                        pattern="[a-z][a-z0-9_]{0,63}"
                        value={doc.documentKey}
                        onChange={(e) =>
                          updateDoc(doc.uid, {
                            keyLocked: true,
                            documentKey: e.target.value.toLowerCase(),
                          })
                        }
                        className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                      />
                    </div>

                    <div className="flex flex-col sm:col-span-2">
                      <label
                        htmlFor={`${doc.uid}-desc`}
                        className="text-xs font-semibold text-slate-800"
                      >
                        Instruction for Citizen (Optional)
                      </label>
                      <input
                        id={`${doc.uid}-desc`}
                        type="text"
                        placeholder="e.g. Upload front and back clearly"
                        value={doc.description}
                        onChange={(e) =>
                          updateDoc(doc.uid, { description: e.target.value })
                        }
                        className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      />
                    </div>

                    <div className="flex items-end justify-between gap-2">
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={doc.isRequired}
                          onChange={(e) =>
                            updateDoc(doc.uid, { isRequired: e.target.checked })
                          }
                          className="h-4 w-4 rounded"
                        />
                        <span>Required</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => removeDoc(doc.uid)}
                        className="min-h-10 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid gap-4 sm:grid-cols-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-800">
                        Allowed File Types *
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {MIME_CHOICES.map((mc) => (
                          <label
                            key={mc.mime}
                            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800"
                          >
                            <input
                              type="checkbox"
                              checked={doc.allowedMimeTypes.includes(mc.mime)}
                              onChange={() => toggleDocMime(doc.uid, mc.mime)}
                              className="h-4 w-4 rounded"
                            />
                            <span>{mc.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col">
                      <label
                        htmlFor={`${doc.uid}-size`}
                        className="text-xs font-semibold text-slate-800"
                      >
                        Max Size (KB)
                      </label>
                      <input
                        id={`${doc.uid}-size`}
                        type="number"
                        min={10}
                        max={10240}
                        required
                        value={doc.maxSizeKb}
                        onChange={(e) =>
                          updateDoc(doc.uid, {
                            maxSizeKb: Number(e.target.value) || 300,
                          })
                        }
                        className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {[
                          { label: "300 KB", val: 300 },
                          { label: "1 MB", val: 1024 },
                          { label: "2 MB", val: 2048 },
                        ].map((preset) => (
                          <button
                            key={preset.val}
                            type="button"
                            onClick={() =>
                              updateDoc(doc.uid, { maxSizeKb: preset.val })
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col">
                      <label
                        htmlFor={`${doc.uid}-count`}
                        className="text-xs font-semibold text-slate-800"
                      >
                        Max Files Allowed
                      </label>
                      <input
                        id={`${doc.uid}-count`}
                        type="number"
                        min={1}
                        max={10}
                        required
                        value={doc.maxFileCount}
                        onChange={(e) =>
                          updateDoc(doc.uid, {
                            maxFileCount: Math.max(
                              1,
                              Number(e.target.value) || 1
                            ),
                          })
                        }
                        className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                      />
                    </div>
                  </div>
                </fieldset>
              ))}
            </div>
          )}
        </section>

        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => router.push("/owner/services")}
            className="min-h-12 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-12 rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {busy
              ? "Saving..."
              : mode === "create"
                ? "Create Service"
                : "Save New Version"}
          </button>
        </div>
      </form>

      {/* Native <dialog> for Adding a Category inline */}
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
        <form onSubmit={handleCreateCategory} className="mt-4 space-y-4">
          <div className="flex flex-col">
            <label
              htmlFor="new-category-name"
              className="text-xs font-semibold text-slate-800"
            >
              Category Name *
            </label>
            <input
              id="new-category-name"
              type="text"
              required
              minLength={2}
              placeholder="e.g. Government Jobs"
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
