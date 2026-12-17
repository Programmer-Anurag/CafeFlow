export type UserRole = "OWNER";

export type RequestSource = "ONLINE" | "WALK_IN";

export type RequestStatus =
  | "DRAFT"
  | "CREATED"
  | "UNDER_REVIEW"
  | "CORRECTION_REQUIRED"
  | "READY_FOR_APPLICATION"
  | "COMPLETED"
  | "CANCELLED";

export type ApplicationStatus =
  | "NOT_SUBMITTED"
  | "SUBMITTED"
  | "PROCESSING"
  | "APPROVED"
  | "REJECTED"
  | "CORRECTION_REQUIRED";

export type VerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";

export type FieldType =
  | "TEXT"
  | "TEXTAREA"
  | "NUMBER"
  | "DATE"
  | "SELECT"
  | "RADIO"
  | "CHECKBOX"
  | "PHONE"
  | "EMAIL";

export type RequestDocumentType = "CUSTOMER_UPLOAD" | "FINAL_DOCUMENT";

export interface FieldValidationRules {
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  patternMessage?: string;
  min?: number;
  max?: number;
  minDate?: string;
  maxDate?: string;
}

export interface SelectOptionItem {
  label: string;
  value: string;
}

export interface ServiceField {
  fieldKey: string;
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  options?: string[] | SelectOptionItem[] | null;
  validationRules?: FieldValidationRules | null;
  displayOrder: number;
}

export interface DocumentRequirement {
  id?: string;
  documentKey: string;
  label: string;
  description?: string | null;
  isRequired: boolean;
  allowedMimeTypes: string[];
  maxSizeBytes: number;
  maxFileCount: number;
}

export interface ServiceVersion {
  id: string;
  versionNumber: number;
  fields: ServiceField[];
  documentRequirements: DocumentRequirement[];
}

export interface ServiceCategory {
  name: string;
  slug: string;
}

export interface ServiceListItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: ServiceCategory;
  versions: ServiceVersion[];
}

export interface ServiceDetail {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: ServiceCategory;
  version: ServiceVersion;
}

export interface CustomerProfile {
  id: string;
  fullName: string;
  phone: string;
  email?: string | null;
  phoneVerifiedAt?: string | null;
}

export interface OwnerProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive?: boolean;
  createdAt?: string;
}

export interface RequestFieldValue {
  fieldKey: string;
  fieldLabelSnapshot: string;
  value: unknown;
}

export interface RequestDocument {
  id: string;
  documentRequirementId?: string | null;
  documentType: RequestDocumentType;
  documentNameSnapshot: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  verificationStatus: VerificationStatus;
  rejectionReason?: string | null;
  uploadedAt: string;
}

export interface ApplicationRecord {
  id: string;
  portalName: string;
  applicationReferenceNumber: string | null;
  applicationStatus: ApplicationStatus;
  submittedAt: string | null;
  remarks?: string | null;
  createdAt?: string;
  createdByUser?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface RequestHistoryItem {
  id: string;
  eventType: string;
  oldState: Record<string, unknown> | null;
  newState: Record<string, unknown> | null;
  note: string | null;
  createdAt: string;
  actorUser?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface ServiceRequestSummary {
  id: string;
  source: RequestSource;
  requestStatus: RequestStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: CustomerProfile;
  serviceVersion: {
    versionNumber: number;
    service: {
      id: string;
      name: string;
      slug: string;
      category?: ServiceCategory;
    };
  };
  applicationRecords?: ApplicationRecord[];
  documents?: {
    id: string;
    documentNameSnapshot: string;
    documentType: RequestDocumentType;
    verificationStatus: VerificationStatus;
  }[];
  _count?: {
    documents: number;
  };
}

export interface ServiceRequestDetail {
  id: string;
  customerId: string;
  serviceVersionId: string;
  source: RequestSource;
  requestStatus: RequestStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: CustomerProfile;
  serviceVersion: {
    id: string;
    versionNumber: number;
    fields?: ServiceField[];
    service: {
      id: string;
      name: string;
      slug: string;
      description?: string | null;
      category: ServiceCategory;
    };
    documentRequirements: DocumentRequirement[];
  };
  fieldValues: RequestFieldValue[];
  documents: RequestDocument[];
  applicationRecords: ApplicationRecord[];
  history: RequestHistoryItem[];
}

export interface OwnerServiceCategory {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  _count?: {
    services: number;
  };
}

export interface OwnerServiceVersion extends ServiceVersion {
  isPublished: boolean;
  notes?: string | null;
  createdAt: string;
  _count?: {
    requests: number;
  };
}

export interface OwnerService {
  id: string;
  name: string;
  slug: string;
  categoryId: string;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  category: OwnerServiceCategory;
  versions: OwnerServiceVersion[];
}

export interface ServiceFieldInput {
  fieldKey: string;
  label: string;
  fieldType: FieldType;
  isRequired: boolean;
  options?: string[] | SelectOptionItem[] | null;
  validationRules?: FieldValidationRules | null;
  displayOrder: number;
}

export interface DocumentRequirementInput {
  documentKey: string;
  label: string;
  description?: string | null;
  isRequired: boolean;
  allowedMimeTypes: string[];
  maxSizeBytes: number;
  maxFileCount: number;
}

