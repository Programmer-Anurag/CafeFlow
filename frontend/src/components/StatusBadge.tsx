import type {
  ApplicationStatus,
  RequestSource,
  RequestStatus,
  VerificationStatus,
} from "@/types";

const REQUEST_STATUS_CONFIG: Record<
  RequestStatus,
  { label: string; symbol: string; classes: string }
> = {
  DRAFT: {
    label: "Draft",
    symbol: "✎",
    classes: "bg-slate-100 text-slate-800 border-slate-300",
  },
  CREATED: {
    label: "Received",
    symbol: "●",
    classes: "bg-blue-50 text-blue-900 border-blue-300",
  },
  UNDER_REVIEW: {
    label: "Checking Docs",
    symbol: "◐",
    classes: "bg-amber-50 text-amber-900 border-amber-300",
  },
  CORRECTION_REQUIRED: {
    label: "Action Needed",
    symbol: "!",
    classes: "bg-orange-50 text-orange-900 border-orange-300",
  },
  READY_FOR_APPLICATION: {
    label: "Ready for Portal",
    symbol: "▶",
    classes: "bg-indigo-50 text-indigo-900 border-indigo-300",
  },
  COMPLETED: {
    label: "Completed",
    symbol: "✓",
    classes: "bg-emerald-50 text-emerald-900 border-emerald-300",
  },
  CANCELLED: {
    label: "Cancelled",
    symbol: "✕",
    classes: "bg-rose-50 text-rose-900 border-rose-300",
  },
};

const VERIFICATION_CONFIG: Record<
  VerificationStatus,
  { label: string; symbol: string; classes: string }
> = {
  PENDING: {
    label: "Awaiting Check",
    symbol: "◷",
    classes: "bg-amber-50 text-amber-900 border-amber-300",
  },
  VERIFIED: {
    label: "Verified",
    symbol: "✓",
    classes: "bg-emerald-50 text-emerald-900 border-emerald-300",
  },
  REJECTED: {
    label: "Needs Re-upload",
    symbol: "✕",
    classes: "bg-rose-50 text-rose-900 border-rose-300",
  },
};

const APPLICATION_STATUS_CONFIG: Record<
  ApplicationStatus,
  { label: string; symbol: string; classes: string }
> = {
  NOT_SUBMITTED: {
    label: "Not Filed Yet",
    symbol: "○",
    classes: "bg-slate-100 text-slate-800 border-slate-300",
  },
  SUBMITTED: {
    label: "Filed on Portal",
    symbol: "↗",
    classes: "bg-blue-50 text-blue-900 border-blue-300",
  },
  PROCESSING: {
    label: "Govt Processing",
    symbol: "◐",
    classes: "bg-amber-50 text-amber-900 border-amber-300",
  },
  APPROVED: {
    label: "Approved",
    symbol: "✓",
    classes: "bg-emerald-50 text-emerald-900 border-emerald-300",
  },
  REJECTED: {
    label: "Rejected",
    symbol: "✕",
    classes: "bg-rose-50 text-rose-900 border-rose-300",
  },
  CORRECTION_REQUIRED: {
    label: "Correction Needed",
    symbol: "!",
    classes: "bg-orange-50 text-orange-900 border-orange-300",
  },
};

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  const cfg = REQUEST_STATUS_CONFIG[status] || REQUEST_STATUS_CONFIG.CREATED;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold whitespace-nowrap ${cfg.classes}`}
    >
      <span aria-hidden="true">{cfg.symbol}</span>
      <span>{cfg.label}</span>
    </span>
  );
}

export function VerificationStatusBadge({
  status,
}: {
  status: VerificationStatus;
}) {
  const cfg = VERIFICATION_CONFIG[status] || VERIFICATION_CONFIG.PENDING;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cfg.classes}`}
    >
      <span aria-hidden="true">{cfg.symbol}</span>
      <span>{cfg.label}</span>
    </span>
  );
}

export function ApplicationStatusBadge({
  status,
}: {
  status: ApplicationStatus;
}) {
  const cfg =
    APPLICATION_STATUS_CONFIG[status] || APPLICATION_STATUS_CONFIG.NOT_SUBMITTED;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cfg.classes}`}
    >
      <span aria-hidden="true">{cfg.symbol}</span>
      <span>{cfg.label}</span>
    </span>
  );
}

export function SourceBadge({ source }: { source: RequestSource }) {
  const isWalkIn = source === "WALK_IN";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
        isWalkIn
          ? "bg-purple-50 text-purple-900 border-purple-200"
          : "bg-sky-50 text-sky-900 border-sky-200"
      }`}
    >
      <span aria-hidden="true">{isWalkIn ? "🏪" : "🌐"}</span>
      <span>{isWalkIn ? "At Cafe" : "Online"}</span>
    </span>
  );
}
