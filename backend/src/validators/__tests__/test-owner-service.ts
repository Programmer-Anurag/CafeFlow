import {
  createCategorySchema,
  createOwnerServiceSchema,
  createServiceVersionSchema,
  toSafeSlug,
  toSafeKey,
} from "../owner-service.validator.js";
import { FieldType } from "../../generated/prisma/enums.js";

function assert(condition: boolean, label: string) {
  if (!condition) throw new Error(`Assertion failed: ${label}`);
  console.log(`${label}: PASS`);
}

function testOwnerServiceValidator() {
  console.log("=== Testing Owner Service & Form Builder Validator ===");

  assert(
    toSafeSlug("Domicile Certificate (निवास प्रमाण पत्र)") === "domicile-certificate",
    "Slug helper strips non-ASCII cleanly"
  );
  assert(
    toSafeKey("Father / Husband Name") === "father_husband_name",
    "Key helper generates snake_case key"
  );

  // Category validation
  assert(
    createCategorySchema.safeParse({ name: "Government Jobs" }).success,
    "Category schema (valid)"
  );
  assert(
    !createCategorySchema.safeParse({ name: "A" }).success,
    "Category schema (short name rejected)"
  );

  // Full service creation validation
  const validService = createOwnerServiceSchema.safeParse({
    name: "Domicile Certificate",
    categoryId: "11111111-1111-4111-8111-111111111111",
    description: "UP residence certificate",
    isPublished: true,
    fields: [
      {
        fieldKey: "applicant_name",
        label: "Applicant Full Name",
        fieldType: FieldType.TEXT,
        isRequired: true,
        displayOrder: 1,
      },
      {
        fieldKey: "district",
        label: "District",
        fieldType: FieldType.SELECT,
        isRequired: true,
        options: ["Lucknow", "Varanasi", "Prayagraj"],
        displayOrder: 2,
      },
    ],
    documentRequirements: [
      {
        documentKey: "aadhaar_card",
        label: "Aadhaar Card",
        isRequired: true,
        allowedMimeTypes: ["application/pdf", "image/jpeg"],
        maxSizeBytes: 2 * 1024 * 1024,
        maxFileCount: 1,
      },
    ],
  });
  assert(validService.success, "Create service schema (valid)");

  // SELECT without options should fail
  const selectWithoutOptions = createOwnerServiceSchema.safeParse({
    name: "Test Service",
    categoryId: "11111111-1111-4111-8111-111111111111",
    fields: [
      {
        fieldKey: "gender",
        label: "Gender",
        fieldType: FieldType.SELECT,
        isRequired: true,
        options: [],
      },
    ],
  });
  assert(
    !selectWithoutOptions.success,
    "SELECT field without options rejected"
  );

  // Duplicate fieldKey should fail
  const dupFieldKey = createServiceVersionSchema.safeParse({
    fields: [
      {
        fieldKey: "name",
        label: "Name 1",
        fieldType: FieldType.TEXT,
        isRequired: true,
      },
      {
        fieldKey: "name",
        label: "Name 2",
        fieldType: FieldType.TEXT,
        isRequired: true,
      },
    ],
  });
  assert(!dupFieldKey.success, "Duplicate fieldKey rejected");
}

testOwnerServiceValidator();
