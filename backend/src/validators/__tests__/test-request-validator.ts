import { createRequestSchema } from "../request.validator.js";
import { validateServiceFields } from "../service-fields.validator.js";
import { FieldType } from "../../generated/prisma/enums.js";

function testRequestValidator() {
  console.log("=== Testing Request Submission Validator ===");

  // 1. Top-level createRequestSchema
  const validTop = createRequestSchema.safeParse({
    serviceSlug: "income-certificate",
    fields: {
      applicant_name: "Amit Patel",
      annual_income: 180000,
    },
    notes: "Need urgently for scholarship.",
  });
  console.log("Top-level schema (Valid):", validTop.success ? "PASS" : "FAIL");

  const invalidSlug = createRequestSchema.safeParse({
    serviceSlug: "",
    fields: {},
  });
  console.log("Top-level schema (Empty slug rejection):", !invalidSlug.success ? "PASS" : "FAIL");

  const tooLongNotes = createRequestSchema.safeParse({
    serviceSlug: "income-certificate",
    notes: "A".repeat(501),
  });
  console.log("Top-level schema (Long notes rejection):", !tooLongNotes.success ? "PASS" : "FAIL");

  // 2. Integration with dynamic service fields
  const mockIncomeFields = [
    {
      fieldKey: "applicant_name",
      label: "Applicant Full Name",
      fieldType: FieldType.TEXT,
      isRequired: true,
      validationRules: { minLength: 3 },
    },
    {
      fieldKey: "annual_income",
      label: "Annual Income",
      fieldType: FieldType.NUMBER,
      isRequired: true,
      validationRules: { min: 1000 },
    },
  ];

  const validFieldsRes = validateServiceFields(mockIncomeFields, validTop.data?.fields);
  console.log("Dynamic fields validation (Valid):", validFieldsRes.isValid ? "PASS" : "FAIL");

  const invalidFieldsRes = validateServiceFields(mockIncomeFields, {
    applicant_name: "A",
    annual_income: 0,
  });
  console.log("Dynamic fields validation (Invalid input):", !invalidFieldsRes.isValid ? "PASS" : "FAIL");
  console.log("Expected field errors caught:", invalidFieldsRes.errors.length);
}

testRequestValidator();
