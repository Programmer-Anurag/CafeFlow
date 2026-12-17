import type {
  ApplicationRecord,
  ApplicationStatus,
  CustomerProfile,
  DocumentRequirementInput,
  OwnerProfile,
  OwnerService,
  OwnerServiceCategory,
  OwnerServiceVersion,
  RequestDocument,
  RequestHistoryItem,
  RequestSource,
  RequestStatus,
  ServiceDetail,
  ServiceFieldInput,
  ServiceListItem,
  ServiceRequestDetail,
  ServiceRequestSummary,
} from "@/types";

export class ApiError extends Error {
  status: number;
  errors?: Array<{ field?: string; message: string }>;

  constructor(
    message: string,
    status: number,
    errors?: Array<{ field?: string; message: string }>
  ) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const isFormData = options.body instanceof FormData;

  const headers: Record<string, string> = {};
  if (!isFormData && !("Content-Type" in (options.headers || {}))) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(path, {
    ...options,
    credentials: "include",
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  const payload = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new ApiError(
      payload.message || `Request failed with status ${res.status}`,
      res.status,
      payload.errors
    );
  }

  return payload as T;
}

/* ---------------- Public Services ---------------- */

export async function getServices() {
  return apiFetch<{ success: boolean; count: number; data: ServiceListItem[] }>(
    "/api/services",
    { cache: "no-store" }
  );
}

export async function getServiceBySlug(slug: string) {
  return apiFetch<{ success: boolean; data: ServiceDetail }>(
    `/api/services/${encodeURIComponent(slug)}`,
    { cache: "no-store" }
  );
}

/* ---------------- Customer Auth ---------------- */

export async function sendCustomerOtp(phone: string) {
  return apiFetch<{
    success: boolean;
    message: string;
    expiresInSeconds: number;
    devOtp?: string;
  }>("/api/auth/customer/send-otp", {
    method: "POST",
    body: JSON.stringify({ phone }),
  });
}

export async function verifyCustomerOtp(data: {
  phone: string;
  otp: string;
  fullName: string;
}) {
  return apiFetch<{
    success: boolean;
    message: string;
    token: string;
    customer: CustomerProfile;
  }>("/api/auth/customer/verify-otp", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function getCustomerMe() {
  return apiFetch<{
    success: boolean;
    data: { customer: CustomerProfile; session: { id: string; expiresAt: string } };
  }>("/api/auth/customer/me", { cache: "no-store" });
}

export async function logoutCustomer() {
  return apiFetch<{ success: boolean; message: string }>(
    "/api/auth/customer/logout",
    { method: "POST" }
  );
}

/* ---------------- Customer Requests & Documents ---------------- */

export async function createCustomerRequest(data: {
  serviceSlug: string;
  fields: Record<string, unknown>;
  notes?: string;
}) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: ServiceRequestDetail;
  }>("/api/requests", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function getMyRequests() {
  return apiFetch<{
    success: boolean;
    count: number;
    data: ServiceRequestSummary[];
  }>("/api/requests", { cache: "no-store" });
}

export async function getMyRequestById(id: string) {
  return apiFetch<{ success: boolean; data: ServiceRequestDetail }>(
    `/api/requests/${encodeURIComponent(id)}`,
    { cache: "no-store" }
  );
}

export async function uploadCustomerDocument(
  requestId: string,
  documentKey: string,
  file: File
) {
  const formData = new FormData();
  formData.append("documentKey", documentKey);
  formData.append("file", file);

  return apiFetch<{
    success: boolean;
    message: string;
    data: RequestDocument;
  }>(`/api/requests/${encodeURIComponent(requestId)}/documents`, {
    method: "POST",
    body: formData,
  });
}

export async function deleteCustomerDocument(
  requestId: string,
  documentId: string
) {
  return apiFetch<{ success: boolean; message: string }>(
    `/api/requests/${encodeURIComponent(requestId)}/documents/${encodeURIComponent(documentId)}`,
    { method: "DELETE" }
  );
}

export function getCustomerDocumentDownloadUrl(
  requestId: string,
  documentId: string
) {
  return `/api/requests/${encodeURIComponent(requestId)}/documents/${encodeURIComponent(documentId)}/download`;
}

/* ---------------- Owner Auth ---------------- */

export async function ownerLogin(data: { email: string; password: string }) {
  return apiFetch<{
    success: boolean;
    message: string;
    token: string;
    owner: OwnerProfile;
  }>("/api/owner/auth/login", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function getOwnerMe() {
  return apiFetch<{ success: boolean; data: { owner: OwnerProfile } }>(
    "/api/owner/auth/me",
    { cache: "no-store" }
  );
}

export async function ownerLogout() {
  return apiFetch<{ success: boolean; message: string }>(
    "/api/owner/auth/logout",
    { method: "POST" }
  );
}

/* ---------------- Owner Request Management ---------------- */

export async function getOwnerRequests(params?: {
  status?: RequestStatus | "";
  source?: RequestSource | "";
  search?: string;
  page?: number;
  limit?: number;
}) {
  const qs = new URLSearchParams();
  if (params?.status) qs.set("status", params.status);
  if (params?.source) qs.set("source", params.source);
  if (params?.search) qs.set("search", params.search);
  if (params?.page) qs.set("page", String(params.page));
  if (params?.limit) qs.set("limit", String(params.limit));

  const queryStr = qs.toString();
  return apiFetch<{
    success: boolean;
    count: number;
    total: number;
    page: number;
    totalPages: number;
    data: ServiceRequestSummary[];
  }>(`/api/owner/requests${queryStr ? `?${queryStr}` : ""}`, {
    cache: "no-store",
  });
}

export async function getOwnerRequestById(id: string) {
  return apiFetch<{ success: boolean; data: ServiceRequestDetail }>(
    `/api/owner/requests/${encodeURIComponent(id)}`,
    { cache: "no-store" }
  );
}

export async function createWalkInRequest(data: {
  customer: {
    fullName: string;
    phone: string;
    email?: string;
  };
  serviceSlug: string;
  isDraft: boolean;
  fields: Record<string, unknown>;
  notes?: string;
}) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: ServiceRequestDetail;
  }>("/api/owner/requests/walk-in", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateOwnerRequestFields(
  requestId: string,
  data: {
    fields: Record<string, unknown>;
    submit?: boolean;
    notes?: string;
  }
) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: ServiceRequestDetail;
  }>(`/api/owner/requests/${encodeURIComponent(requestId)}/fields`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export async function uploadOwnerDocument(
  requestId: string,
  documentKey: string,
  file: File
) {
  const formData = new FormData();
  formData.append("documentKey", documentKey);
  formData.append("file", file);

  return apiFetch<{
    success: boolean;
    message: string;
    data: RequestDocument;
  }>(`/api/owner/requests/${encodeURIComponent(requestId)}/documents`, {
    method: "POST",
    body: formData,
  });
}

export async function verifyOwnerDocument(
  requestId: string,
  documentId: string,
  data: { status: "VERIFIED" | "REJECTED"; rejectionReason?: string }
) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: RequestDocument;
  }>(
    `/api/owner/requests/${encodeURIComponent(requestId)}/documents/${encodeURIComponent(documentId)}/verify`,
    {
      method: "PATCH",
      body: JSON.stringify(data),
    }
  );
}

export async function updateOwnerRequestStatus(
  requestId: string,
  data: { status: RequestStatus; note?: string }
) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: ServiceRequestDetail;
  }>(`/api/owner/requests/${encodeURIComponent(requestId)}/status`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export function getOwnerDocumentDownloadUrl(
  requestId: string,
  documentId: string
) {
  return `/api/owner/requests/${encodeURIComponent(requestId)}/documents/${encodeURIComponent(documentId)}/download`;
}

export async function createOwnerApplicationRecord(
  requestId: string,
  data: {
    portalName: string;
    applicationReferenceNumber?: string;
    applicationStatus: ApplicationStatus;
    submittedAt?: string;
    remarks?: string;
  }
) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: ApplicationRecord;
  }>(`/api/owner/requests/${encodeURIComponent(requestId)}/applications`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateOwnerApplicationRecord(
  requestId: string,
  applicationId: string,
  data: {
    portalName?: string;
    applicationReferenceNumber?: string | null;
    applicationStatus?: ApplicationStatus;
    submittedAt?: string;
    remarks?: string | null;
  }
) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: ApplicationRecord;
  }>(
    `/api/owner/requests/${encodeURIComponent(requestId)}/applications/${encodeURIComponent(applicationId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(data),
    }
  );
}

export async function uploadOwnerFinalDocument(
  requestId: string,
  file: File,
  documentName: string,
  markCompleted: boolean
) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("documentName", documentName);
  formData.append("markCompleted", String(markCompleted));

  return apiFetch<{
    success: boolean;
    message: string;
    data: RequestDocument;
  }>(`/api/owner/requests/${encodeURIComponent(requestId)}/final-documents`, {
    method: "POST",
    body: formData,
  });
}

export async function recordPhysicalCollection(
  requestId: string,
  note?: string
) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: RequestHistoryItem;
  }>(
    `/api/owner/requests/${encodeURIComponent(requestId)}/physical-collection`,
    {
      method: "POST",
      body: JSON.stringify({ note }),
    }
  );
}

/* ---------------- WhatsApp Bot Simulator ---------------- */

export async function sendSimulatedWhatsAppMessage(params: {
  phone: string;
  text?: string;
  file?: File;
}) {
  const formData = new FormData();
  formData.append("phone", params.phone);
  if (params.text !== undefined) {
    formData.append("text", params.text);
  }
  if (params.file) {
    formData.append("file", params.file);
  }

  return apiFetch<{
    success: boolean;
    data: {
      reply: string;
      step: string;
      requestId?: string | null;
    };
  }>("/api/webhooks/whatsapp/simulate", {
    method: "POST",
    body: formData,
  });
}

/* ---------------- Owner Service & Form Management ---------------- */

export async function getOwnerCategories() {
  return apiFetch<{
    success: boolean;
    count: number;
    data: OwnerServiceCategory[];
  }>("/api/owner/services/categories", { cache: "no-store" });
}

export async function createOwnerCategory(data: {
  name: string;
  slug?: string;
}) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: OwnerServiceCategory;
  }>("/api/owner/services/categories", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function getOwnerServices() {
  return apiFetch<{
    success: boolean;
    count: number;
    data: OwnerService[];
  }>("/api/owner/services", { cache: "no-store" });
}

export async function getOwnerServiceById(serviceId: string) {
  return apiFetch<{
    success: boolean;
    data: OwnerService;
  }>(`/api/owner/services/${encodeURIComponent(serviceId)}`, {
    cache: "no-store",
  });
}

export async function createOwnerService(data: {
  name: string;
  slug?: string;
  categoryId: string;
  description?: string;
  isActive?: boolean;
  notes?: string;
  isPublished?: boolean;
  fields: ServiceFieldInput[];
  documentRequirements: DocumentRequirementInput[];
}) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: OwnerService;
  }>("/api/owner/services", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function toggleOwnerServiceStatus(
  serviceId: string,
  isActive: boolean
) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: OwnerService;
  }>(`/api/owner/services/${encodeURIComponent(serviceId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isActive }),
  });
}

export async function createOwnerServiceVersion(
  serviceId: string,
  data: {
    notes?: string;
    isPublished?: boolean;
    fields: ServiceFieldInput[];
    documentRequirements: DocumentRequirementInput[];
  }
) {
  return apiFetch<{
    success: boolean;
    message: string;
    data: OwnerServiceVersion;
  }>(`/api/owner/services/${encodeURIComponent(serviceId)}/versions`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

