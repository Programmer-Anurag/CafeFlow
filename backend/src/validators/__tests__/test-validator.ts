import {
  validateServiceFields,
  validateDocumentUploads,
  ServiceFieldDefinition,
  DocumentRequirementDefinition,
} from "../service-fields.validator.js";
import { FieldType } from "../../generated/prisma/enums.js";

function runTests() {
  console.log("=== Testing validateServiceFields ===");

  const fields: ServiceFieldDefinition[] = [
    {
      fieldKey: "applicant_name",
      label: "Applicant Name",
      fieldType: FieldType.TEXT,
      isRequired: true,
      validationRules: { minLength: 3, maxLength: 50 },
    },
    {
      fieldKey: "annual_income",
      label: "Annual Income",
      fieldType: FieldType.NUMBER,
      isRequired: true,
      validationRules: { min: 1000, max: 10000000 },
    },
    {
      fieldKey: "phone_number",
      label: "Mobile Number",
      fieldType: FieldType.PHONE,
      isRequired: true,
    },
    {
      fieldKey: "email_address",
      label: "Email Address",
      fieldType: FieldType.EMAIL,
      isRequired: false,
    },
    {
      fieldKey: "gender",
      label: "Gender",
      fieldType: FieldType.SELECT,
      isRequired: true,
      options: [
        { label: "Male", value: "MALE" },
        { label: "Female", value: "FEMALE" },
      ],
    },
    {
      fieldKey: "declaration",
      label: "Declaration Accepted",
      fieldType: FieldType.CHECKBOX,
      isRequired: true,
    },
  ];

  // Test 1: Valid input
  const validRes = validateServiceFields(fields, {
    applicant_name: "Rahul Kumar",
    annual_income: 120000,
    phone_number: "9876543210",
    email_address: "rahul@example.com",
    gender: "MALE",
    declaration: true,
  });

  console.log("Test 1 (Valid Submission):", validRes.isValid ? "PASS" : "FAIL");
  if (!validRes.isValid) console.error(validRes.errors);

  // Test 2: Invalid input (missing required, invalid phone, out of bounds income, wrong select)
  const invalidRes = validateServiceFields(fields, {
    applicant_name: "R", // too short
    annual_income: 500, // below min
    phone_number: "12345", // invalid phone
    gender: "OTHER", // invalid option
    // declaration missing
  });

  console.log("Test 2 (Invalid Submission):", !invalidRes.isValid ? "PASS" : "FAIL");
  console.log("Expected errors caught:", invalidRes.errors.length);
  for (const err of invalidRes.errors) {
    console.log(` - [${err.field}]: ${err.message}`);
  }

  console.log("\n=== Testing validateDocumentUploads ===");

  const docRequirements: DocumentRequirementDefinition[] = [
    {
      documentKey: "aadhaar_card",
      label: "Aadhaar Card",
      isRequired: true,
      allowedMimeTypes: ["application/pdf", "image/jpeg"],
      maxSizeBytes: 2 * 1024 * 1024, // 2MB
      maxFileCount: 1,
    },
    {
      documentKey: "photo",
      label: "Passport Photo",
      isRequired: true,
      allowedMimeTypes: ["image/jpeg", "image/png"],
      maxSizeBytes: 300 * 1024, // 300KB
      maxFileCount: 1,
    },
  ];

  // Doc Test 1: Valid
  const docValidRes = validateDocumentUploads(docRequirements, [
    {
      documentKey: "aadhaar_card",
      originalFilename: "aadhaar.pdf",
      mimeType: "application/pdf",
      sizeBytes: 500 * 1024,
    },
    {
      documentKey: "photo",
      originalFilename: "photo.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 150 * 1024,
    },
  ]);
  console.log("Doc Test 1 (Valid Docs):", docValidRes.isValid ? "PASS" : "FAIL");

  // Doc Test 2: Invalid (oversized photo, wrong MIME type aadhaar)
  const docInvalidRes = validateDocumentUploads(docRequirements, [
    {
      documentKey: "aadhaar_card",
      originalFilename: "aadhaar.exe",
      mimeType: "application/x-msdownload",
      sizeBytes: 500 * 1024,
    },
    {
      documentKey: "photo",
      originalFilename: "photo.png",
      mimeType: "image/png",
      sizeBytes: 500 * 1024, // exceeds 300KB
    },
  ]);
  console.log("Doc Test 2 (Invalid Docs):", !docInvalidRes.isValid ? "PASS" : "FAIL");
  for (const err of docInvalidRes.errors) {
    console.log(` - [${err.field}]: ${err.message}`);
  }
}

runTests();
