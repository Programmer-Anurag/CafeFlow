import {
  ownerLoginSchema,
  walkInRequestSchema,
  verifyDocumentSchema,
  updateRequestStatusSchema,
  listOwnerRequestsQuerySchema,
  createApplicationRecordSchema,
  updateApplicationRecordSchema,
} from "../owner.validator.js";
import { validateServiceFields } from "../service-fields.validator.js";
import { signOwnerToken, verifyOwnerToken } from "../../utils/token.js";
import { ALLOWED_REQUEST_STATUS_TRANSITIONS } from "../../routes/owner-request.routes.js";
import {
  ApplicationStatus,
  FieldType,
  RequestStatus,
  UserRole,
} from "../../generated/prisma/enums.js";

function assert(condition: boolean, label: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${label}`);
  }
  console.log(`${label}: PASS`);
}

function testOwnerModule() {
  console.log("=== Testing Owner Auth & Management ===");

  // 1. Owner Login Schema
  assert(
    ownerLoginSchema.safeParse({
      email: "Operator@CyberCafe.local",
      password: "Operator@123456",
    }).success,
    "Owner login schema (valid)"
  );
  assert(
    !ownerLoginSchema.safeParse({
      email: "not-an-email",
      password: "123",
    }).success,
    "Owner login schema (invalid email rejected)"
  );

  // 2. Owner JWT signing & verification
  const token = signOwnerToken("user-123", UserRole.OWNER, 3600);
  const decoded = verifyOwnerToken(token);
  assert(
    decoded !== null &&
      decoded.sub === "user-123" &&
      decoded.role === UserRole.OWNER,
    "Owner JWT sign & verify"
  );

  const tamperedToken = token.slice(0, -4) + "abcd";
  assert(
    verifyOwnerToken(tamperedToken) === null,
    "Owner JWT tampered token rejected"
  );

  const expiredToken = signOwnerToken("user-123", UserRole.OWNER, -10);
  assert(
    verifyOwnerToken(expiredToken) === null,
    "Owner JWT expired token rejected"
  );

  // 3. Walk-in Request Schema & Partial Draft Validation
  const walkInValid = walkInRequestSchema.safeParse({
    customer: {
      fullName: "Suresh Verma",
      phone: "9876543210",
    },
    serviceSlug: "income-certificate",
    isDraft: true,
    fields: {
      applicant_name: "Suresh Verma",
    },
  });
  assert(walkInValid.success, "Walk-in draft schema (valid)");

  const walkInInvalidPhone = walkInRequestSchema.safeParse({
    customer: {
      fullName: "Suresh Verma",
      phone: "12345",
    },
    serviceSlug: "income-certificate",
  });
  assert(
    !walkInInvalidPhone.success,
    "Walk-in schema (invalid phone rejected)"
  );

  const mockFields = [
    {
      fieldKey: "applicant_name",
      label: "Applicant Full Name",
      fieldType: FieldType.TEXT,
      isRequired: true,
    },
    {
      fieldKey: "annual_income",
      label: "Annual Income",
      fieldType: FieldType.NUMBER,
      isRequired: true,
      validationRules: { min: 1000 },
    },
  ];

  // Draft allows missing required field (annual_income)
  const draftPass = validateServiceFields(
    mockFields,
    { applicant_name: "Suresh Verma" },
    { partial: true }
  );
  assert(draftPass.isValid, "Partial draft validation (missing required allowed)");

  // Draft still validates format/rules for provided fields
  const draftBadValue = validateServiceFields(
    mockFields,
    { applicant_name: "Suresh Verma", annual_income: 200 },
    { partial: true }
  );
  assert(
    !draftBadValue.isValid,
    "Partial draft validation (invalid provided field caught)"
  );

  // 4. Document Verification Schema
  assert(
    verifyDocumentSchema.safeParse({ status: "VERIFIED" }).success,
    "Verify document schema (VERIFIED without reason)"
  );
  assert(
    !verifyDocumentSchema.safeParse({ status: "REJECTED" }).success,
    "Verify document schema (REJECTED without reason rejected)"
  );
  assert(
    verifyDocumentSchema.safeParse({
      status: "REJECTED",
      rejectionReason: "Document image is blurry",
    }).success,
    "Verify document schema (REJECTED with reason)"
  );

  // 5. Status & Query Schemas + Transition Map
  assert(
    updateRequestStatusSchema.safeParse({
      status: RequestStatus.UNDER_REVIEW,
      note: "Checking documents",
    }).success,
    "Update request status schema (valid)"
  );
  assert(
    !updateRequestStatusSchema.safeParse({ status: "INVALID_STATUS" }).success,
    "Update request status schema (invalid status rejected)"
  );

  assert(
    listOwnerRequestsQuerySchema.safeParse({
      status: RequestStatus.CREATED,
      page: "2",
      limit: "10",
    }).success,
    "List requests query schema (valid)"
  );

  assert(
    ALLOWED_REQUEST_STATUS_TRANSITIONS[RequestStatus.DRAFT].includes(
      RequestStatus.CREATED
    ),
    "Transition map allows DRAFT -> CREATED"
  );
  assert(
    ALLOWED_REQUEST_STATUS_TRANSITIONS[RequestStatus.COMPLETED].length === 0,
    "Transition map locks COMPLETED terminal state"
  );

  // 6. Government Application Record Schemas
  assert(
    createApplicationRecordSchema.safeParse({
      portalName: "e-District UP",
      applicationReferenceNumber: "UP-2026-123456",
      applicationStatus: ApplicationStatus.SUBMITTED,
      remarks: "Filed on e-District portal",
    }).success,
    "Create application record schema (valid)"
  );
  assert(
    !createApplicationRecordSchema.safeParse({
      portalName: "",
      applicationStatus: ApplicationStatus.SUBMITTED,
    }).success,
    "Create application record schema (empty portalName rejected)"
  );
  assert(
    updateApplicationRecordSchema.safeParse({
      applicationStatus: ApplicationStatus.APPROVED,
      remarks: "Certificate generated",
    }).success,
    "Update application record schema (valid)"
  );
}

testOwnerModule();
