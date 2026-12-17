import type { RequestStatus } from "@/types";

interface RequestProgressStepperProps {
  status: RequestStatus;
  missingRequiredDocs: number;
  totalRequiredDocs: number;
}

export default function RequestProgressStepper({
  status,
  missingRequiredDocs,
  totalRequiredDocs,
}: RequestProgressStepperProps) {
  if (status === "CANCELLED") {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900">
        ✕ This request was cancelled.
      </div>
    );
  }

  const docsDone = totalRequiredDocs === 0 || missingRequiredDocs === 0;

  // Determine 1-based active stage
  let activeStage = 1;
  if (status === "DRAFT") {
    activeStage = 1;
  } else if (status === "CREATED") {
    activeStage = docsDone ? 3 : 2;
  } else if (status === "UNDER_REVIEW" || status === "CORRECTION_REQUIRED") {
    activeStage = 3;
  } else if (status === "READY_FOR_APPLICATION" || status === "COMPLETED") {
    activeStage = 4;
  }

  const stages = [
    {
      step: 1,
      label: "Form Submitted",
      sub: status === "DRAFT" ? "Draft saved" : "Details received",
      done: status !== "DRAFT",
    },
    {
      step: 2,
      label: "Documents",
      sub: docsDone
        ? "All required uploaded"
        : `${missingRequiredDocs} required missing`,
      done: docsDone && status !== "DRAFT",
    },
    {
      step: 3,
      label: "Cafe Verification",
      sub:
        status === "CORRECTION_REQUIRED"
          ? "Needs correction"
          : status === "READY_FOR_APPLICATION" || status === "COMPLETED"
            ? "Verified"
            : "Checking docs",
      done: status === "READY_FOR_APPLICATION" || status === "COMPLETED",
    },
    {
      step: 4,
      label: "Portal & Delivery",
      sub: status === "COMPLETED" ? "Certificate ready" : "Govt filing",
      done: status === "COMPLETED",
    },
  ];

  return (
    <nav aria-label="Application progress" className="mt-4">
      <ol className="grid gap-3 sm:grid-cols-4">
        {stages.map((st) => {
          const isCurrent = st.step === activeStage && !st.done;
          const isWarning =
            (st.step === 2 && !docsDone && status !== "DRAFT") ||
            (st.step === 3 && status === "CORRECTION_REQUIRED");

          return (
            <li
              key={st.step}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex items-center gap-3 rounded-xl border p-3 ${
                st.done
                  ? "border-emerald-200 bg-emerald-50/70"
                  : isWarning
                    ? "border-amber-300 bg-amber-50"
                    : isCurrent
                      ? "border-blue-300 bg-blue-50"
                      : "border-slate-200 bg-slate-50"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  st.done
                    ? "bg-emerald-700 text-white"
                    : isWarning
                      ? "bg-amber-600 text-white"
                      : isCurrent
                        ? "bg-blue-900 text-white"
                        : "bg-slate-200 text-slate-700"
                }`}
              >
                {st.done ? "✓" : st.step}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900">{st.label}</p>
                <p className="text-[11px] font-medium text-slate-600">
                  {st.sub}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
