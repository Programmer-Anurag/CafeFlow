"use client";

import { useId, useRef, useState } from "react";
import type { SelectOptionItem, ServiceField } from "@/types";

interface DynamicFormRendererProps {
  fields: ServiceField[];
  initialValues?: Record<string, unknown>;
  notes?: string;
  allowDraft?: boolean;
  submitLabel?: string;
  draftLabel?: string;
  busy?: boolean;
  serverErrors?: Record<string, string>;
  onSubmit: (
    values: Record<string, unknown>,
    notes: string,
    isDraft: boolean
  ) => Promise<void> | void;
}

function normalizeOptions(
  options: ServiceField["options"]
): SelectOptionItem[] {
  if (!Array.isArray(options)) return [];
  return options
    .map((opt) => {
      if (typeof opt === "string") return { label: opt, value: opt };
      if (opt && typeof opt === "object" && "value" in opt) {
        return {
          label: String((opt as { label?: unknown; value: unknown }).label ?? opt.value),
          value: String((opt as { value: unknown }).value),
        };
      }
      return null;
    })
    .filter((x): x is SelectOptionItem => x !== null);
}

export default function DynamicFormRenderer({
  fields,
  initialValues = {},
  notes: initialNotes = "",
  allowDraft = false,
  submitLabel = "Submit Request",
  draftLabel = "Save as Draft",
  busy = false,
  serverErrors = {},
  onSubmit,
}: DynamicFormRendererProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const init: Record<string, unknown> = {};
    for (const f of fields) {
      if (initialValues[f.fieldKey] !== undefined && initialValues[f.fieldKey] !== null) {
        init[f.fieldKey] = initialValues[f.fieldKey];
      } else if (f.fieldType === "CHECKBOX") {
        init[f.fieldKey] = Array.isArray(f.options) && f.options.length > 0 ? [] : false;
      } else {
        init[f.fieldKey] = "";
      }
    }
    return init;
  });

  const [notes, setNotes] = useState(initialNotes);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [liveMessage, setLiveMessage] = useState("");

  const validateSingleField = (
    field: ServiceField,
    rawVal: unknown,
    isDraftMode: boolean
  ): string | null => {
    const rules = field.validationRules || {};
    const strVal =
      rawVal === undefined || rawVal === null ? "" : String(rawVal).trim();

    if (!isDraftMode && field.isRequired) {
      if (field.fieldType === "CHECKBOX") {
        if (typeof rawVal === "boolean" && !rawVal) {
          return `${field.label} is required.`;
        }
        if (Array.isArray(rawVal) && rawVal.length === 0) {
          return `${field.label} is required.`;
        }
      } else if (strVal === "") {
        return `${field.label} is required.`;
      }
    }

    if (strVal === "" && field.fieldType !== "CHECKBOX") {
      return null;
    }

    if (field.fieldType === "PHONE" && !/^[6-9]\d{9}$/.test(strVal)) {
      return "Enter a valid 10-digit Indian mobile number starting with 6–9.";
    }

    if (
      field.fieldType === "EMAIL" &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(strVal)
    ) {
      return "Enter an email address in the format you@example.com.";
    }

    if (field.fieldType === "NUMBER") {
      const num = Number(strVal);
      if (Number.isNaN(num) || !Number.isFinite(num)) {
        return `${field.label} must be a valid number.`;
      }
      if (rules.min !== undefined && num < rules.min) {
        return `${field.label} cannot be less than ${rules.min}.`;
      }
      if (rules.max !== undefined && num > rules.max) {
        return `${field.label} cannot exceed ${rules.max}.`;
      }
    }

    if (field.fieldType === "TEXT" || field.fieldType === "TEXTAREA") {
      if (rules.minLength !== undefined && strVal.length < rules.minLength) {
        return `${field.label} must be at least ${rules.minLength} characters.`;
      }
      if (rules.maxLength !== undefined && strVal.length > rules.maxLength) {
        return `${field.label} cannot exceed ${rules.maxLength} characters.`;
      }
      if (rules.pattern) {
        try {
          if (!new RegExp(rules.pattern).test(strVal)) {
            return rules.patternMessage || `${field.label} format is invalid.`;
          }
        } catch {
          // ignore malformed regex
        }
      }
    }

    return null;
  };

  const handleFieldChange = (field: ServiceField, nextVal: unknown) => {
    setValues((prev) => ({ ...prev, [field.fieldKey]: nextVal }));

    // Clear existing error on input once resolved
    if (clientErrors[field.fieldKey]) {
      const err = validateSingleField(field, nextVal, false);
      if (!err) {
        setClientErrors((prev) => {
          const copy = { ...prev };
          delete copy[field.fieldKey];
          return copy;
        });
      }
    }
  };

  const handleFieldBlur = (field: ServiceField) => {
    setTouched((prev) => ({ ...prev, [field.fieldKey]: true }));
    const err = validateSingleField(field, values[field.fieldKey], false);
    setClientErrors((prev) => {
      const copy = { ...prev };
      if (err) {
        copy[field.fieldKey] = err;
        setLiveMessage(`${field.label}: ${err}`);
      } else {
        delete copy[field.fieldKey];
      }
      return copy;
    });
  };

  const submitForm = async (isDraftMode: boolean) => {
    const newErrors: Record<string, string> = {};
    const allTouched: Record<string, boolean> = {};

    for (const field of fields) {
      allTouched[field.fieldKey] = true;
      const err = validateSingleField(
        field,
        values[field.fieldKey],
        isDraftMode
      );
      if (err) {
        newErrors[field.fieldKey] = err;
      }
    }

    setTouched(allTouched);
    setClientErrors(newErrors);

    const firstBadField = fields.find((f) => newErrors[f.fieldKey]);
    if (firstBadField) {
      setLiveMessage(
        `${firstBadField.label}: ${newErrors[firstBadField.fieldKey]}`
      );
      const el = document.getElementById(
        `${formId}-${firstBadField.fieldKey}`
      );
      el?.focus();
      return;
    }

    await onSubmit(values, notes.trim(), isDraftMode);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitForm(false);
  };

  const sortedFields = [...fields].sort(
    (a, b) => a.displayOrder - b.displayOrder
  );

  return (
    <form
      ref={formRef}
      method="POST"
      noValidate
      onSubmit={handleSubmit}
      className="space-y-6"
    >
      <div aria-live="polite" className="visually-hidden">
        {liveMessage}
      </div>

      {sortedFields.map((field) => {
        const inputId = `${formId}-${field.fieldKey}`;
        const hintId = `${inputId}-hint`;
        const errorId = `${inputId}-error`;
        const rules = field.validationRules || {};
        const errorMsg =
          clientErrors[field.fieldKey] || serverErrors[field.fieldKey];
        const showInvalid =
          Boolean(errorMsg) && (touched[field.fieldKey] || Boolean(serverErrors[field.fieldKey]));

        const hints: string[] = [];
        if (field.fieldType === "PHONE") hints.push("10-digit mobile number");
        if (rules.minLength) hints.push(`Min ${rules.minLength} characters`);
        if (rules.maxLength) hints.push(`Max ${rules.maxLength} characters`);
        if (rules.min !== undefined) hints.push(`Min ${rules.min}`);
        if (rules.max !== undefined) hints.push(`Max ${rules.max}`);
        const hintText = hints.join(" • ");

        const describedByIds = [
          hintText ? hintId : null,
          showInvalid ? errorId : null,
        ]
          .filter(Boolean)
          .join(" ");

        const inputClass = `mt-1.5 w-full rounded-lg border bg-white px-3.5 py-2.5 text-slate-900 transition-colors ${
          showInvalid
            ? "user-invalid-fallback border-rose-700 bg-rose-50/40"
            : "border-slate-300 hover:border-slate-400"
        }`;

        const optionsList = normalizeOptions(field.options);

        // RADIO group
        if (field.fieldType === "RADIO") {
          return (
            <fieldset
              key={field.fieldKey}
              className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
            >
              <legend className="px-1 text-sm font-semibold text-slate-900">
                {field.label}{" "}
                {field.isRequired && (
                  <span className="text-rose-700" aria-hidden="true">
                    *
                  </span>
                )}
              </legend>
              <div className="mt-2 flex flex-wrap gap-4">
                {optionsList.map((opt, idx) => {
                  const optId = `${inputId}-${idx}`;
                  return (
                    <label
                      key={opt.value}
                      htmlFor={optId}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 hover:bg-slate-50"
                    >
                      <input
                        id={idx === 0 ? inputId : optId}
                        type="radio"
                        name={field.fieldKey}
                        value={opt.value}
                        checked={values[field.fieldKey] === opt.value}
                        onChange={(e) =>
                          handleFieldChange(field, e.target.value)
                        }
                        onBlur={() => handleFieldBlur(field)}
                        aria-describedby={describedByIds || undefined}
                        className="h-4 w-4"
                      />
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
              {showInvalid && (
                <p
                  id={errorId}
                  className="mt-2 flex items-center gap-1.5 text-sm font-medium text-rose-700"
                >
                  <span role="img" aria-label="Error">
                    ⚠
                  </span>
                  <span>{errorMsg}</span>
                </p>
              )}
            </fieldset>
          );
        }

        // CHECKBOX (single boolean or multi-select)
        if (field.fieldType === "CHECKBOX") {
          if (optionsList.length > 0) {
            const selectedArr = Array.isArray(values[field.fieldKey])
              ? (values[field.fieldKey] as string[])
              : [];
            return (
              <fieldset
                key={field.fieldKey}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
              >
                <legend className="px-1 text-sm font-semibold text-slate-900">
                  {field.label}{" "}
                  {field.isRequired && (
                    <span className="text-rose-700" aria-hidden="true">
                      *
                    </span>
                  )}
                </legend>
                <div className="mt-2 flex flex-wrap gap-3">
                  {optionsList.map((opt, idx) => {
                    const optId = `${inputId}-${idx}`;
                    const checked = selectedArr.includes(opt.value);
                    return (
                      <label
                        key={opt.value}
                        htmlFor={optId}
                        className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800"
                      >
                        <input
                          id={idx === 0 ? inputId : optId}
                          type="checkbox"
                          name={field.fieldKey}
                          value={opt.value}
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...selectedArr, opt.value]
                              : selectedArr.filter((v) => v !== opt.value);
                            handleFieldChange(field, next);
                          }}
                          className="h-4 w-4 rounded"
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
                {showInvalid && (
                  <p
                    id={errorId}
                    className="mt-2 flex items-center gap-1.5 text-sm font-medium text-rose-700"
                  >
                    <span role="img" aria-label="Error">
                      ⚠
                    </span>
                    <span>{errorMsg}</span>
                  </p>
                )}
              </fieldset>
            );
          }

          return (
            <div key={field.fieldKey} className="space-y-1">
              <label
                htmlFor={inputId}
                className="inline-flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                <input
                  id={inputId}
                  name={field.fieldKey}
                  type="checkbox"
                  checked={Boolean(values[field.fieldKey])}
                  onChange={(e) => handleFieldChange(field, e.target.checked)}
                  onBlur={() => handleFieldBlur(field)}
                  aria-invalid={showInvalid}
                  aria-describedby={describedByIds || undefined}
                  className="h-5 w-5 rounded"
                />
                <span>
                  {field.label}{" "}
                  {field.isRequired && (
                    <span className="text-rose-700" aria-hidden="true">
                      *
                    </span>
                  )}
                </span>
              </label>
              {showInvalid && (
                <p
                  id={errorId}
                  className="flex items-center gap-1.5 text-sm font-medium text-rose-700"
                >
                  <span role="img" aria-label="Error">
                    ⚠
                  </span>
                  <span>{errorMsg}</span>
                </p>
              )}
            </div>
          );
        }

        // Standard label-above-control fields
        return (
          <div key={field.fieldKey} className="flex flex-col">
            <label
              htmlFor={inputId}
              className="text-sm font-semibold text-slate-900"
            >
              {field.label}{" "}
              {field.isRequired && (
                <span className="text-rose-700" aria-hidden="true">
                  *
                </span>
              )}
            </label>

            {hintText && (
              <span id={hintId} className="mt-0.5 text-xs text-slate-500">
                {hintText}
              </span>
            )}

            {field.fieldType === "TEXTAREA" ? (
              <textarea
                id={inputId}
                name={field.fieldKey}
                rows={3}
                value={String(values[field.fieldKey] ?? "")}
                required={field.isRequired}
                minLength={rules.minLength}
                maxLength={rules.maxLength}
                onChange={(e) => handleFieldChange(field, e.target.value)}
                onBlur={() => handleFieldBlur(field)}
                aria-invalid={showInvalid}
                aria-describedby={describedByIds || undefined}
                className={inputClass}
              />
            ) : field.fieldType === "SELECT" ? (
              <select
                id={inputId}
                name={field.fieldKey}
                value={String(values[field.fieldKey] ?? "")}
                required={field.isRequired}
                onChange={(e) => handleFieldChange(field, e.target.value)}
                onBlur={() => handleFieldBlur(field)}
                aria-invalid={showInvalid}
                aria-describedby={describedByIds || undefined}
                className={inputClass}
              >
                <option value="">-- Select an option --</option>
                {optionsList.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={inputId}
                name={field.fieldKey}
                type={
                  field.fieldType === "NUMBER"
                    ? "number"
                    : field.fieldType === "DATE"
                      ? "date"
                      : field.fieldType === "EMAIL"
                        ? "email"
                        : field.fieldType === "PHONE"
                          ? "tel"
                          : "text"
                }
                inputMode={
                  field.fieldType === "PHONE"
                    ? "numeric"
                    : field.fieldType === "NUMBER"
                      ? "decimal"
                      : undefined
                }
                autoComplete={
                  field.fieldType === "EMAIL"
                    ? "email"
                    : field.fieldType === "PHONE"
                      ? "tel"
                      : field.fieldKey.includes("name")
                        ? "name"
                        : undefined
                }
                value={String(values[field.fieldKey] ?? "")}
                required={field.isRequired}
                minLength={rules.minLength}
                maxLength={
                  field.fieldType === "PHONE" ? 10 : rules.maxLength
                }
                min={rules.min ?? rules.minDate}
                max={rules.max ?? rules.maxDate}
                onChange={(e) => handleFieldChange(field, e.target.value)}
                onBlur={() => handleFieldBlur(field)}
                aria-invalid={showInvalid}
                aria-describedby={describedByIds || undefined}
                className={inputClass}
              />
            )}

            {showInvalid && (
              <p
                id={errorId}
                className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-rose-700"
              >
                <span role="img" aria-label="Error">
                  ⚠
                </span>
                <span>{errorMsg}</span>
              </p>
            )}
          </div>
        );
      })}

      {/* Optional request notes */}
      <div className="flex flex-col">
        <label
          htmlFor={`${formId}-notes`}
          className="text-sm font-semibold text-slate-900"
        >
          Additional Notes (Optional)
        </label>
        <span id={`${formId}-notes-hint`} className="mt-0.5 text-xs text-slate-500">
          Any urgency or special instructions for the cyber cafe operator (max 500 characters).
        </span>
        <textarea
          id={`${formId}-notes`}
          name="notes"
          rows={2}
          maxLength={500}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          aria-describedby={`${formId}-notes-hint`}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 hover:border-slate-400"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="submit"
          disabled={busy}
          className="min-h-12 rounded-xl bg-blue-900 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-950 disabled:opacity-60"
        >
          {busy ? "Submitting..." : submitLabel}
        </button>

        {allowDraft && (
          <button
            type="button"
            disabled={busy}
            onClick={() => submitForm(true)}
            className="min-h-12 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
          >
            {draftLabel}
          </button>
        )}
      </div>
    </form>
  );
}
