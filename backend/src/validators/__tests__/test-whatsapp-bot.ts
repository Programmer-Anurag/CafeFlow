import {
  normalizeWhatsAppPhone,
  toMetaWhatsAppNumber,
} from "../../services/whatsapp-api.service.js";
import {
  formatDocumentPrompt,
  formatFieldPrompt,
  parseAndValidateBotFieldReply,
} from "../../services/whatsapp-bot.service.js";
import { FieldType } from "../../generated/prisma/enums.js";

function assert(condition: boolean, label: string) {
  if (!condition) throw new Error(`Assertion failed: ${label}`);
  console.log(`${label}: PASS`);
}

function testWhatsAppBotHelpers() {
  console.log("=== Testing WhatsApp Bot Helpers & Field Parsing ===");

  assert(
    normalizeWhatsAppPhone("919876543210") === "9876543210",
    "Normalize +91 phone to 10 digits"
  );
  assert(
    toMetaWhatsAppNumber("9876543210") === "919876543210",
    "Convert 10-digit phone to Meta 91 format"
  );

  // Mock SELECT field
  const selectField = {
    id: "f1",
    serviceVersionId: "v1",
    fieldKey: "gender",
    label: "Gender",
    fieldType: FieldType.SELECT,
    isRequired: true,
    options: ["Male", "Female", "Other"],
    validationRules: null,
    displayOrder: 1,
  };

  const prompt = formatFieldPrompt(selectField, 0, 3);
  assert(
    prompt.includes("1. Male") && prompt.includes("2. Female"),
    "SELECT prompt includes numbered options"
  );

  const numReply = parseAndValidateBotFieldReply(selectField, "2");
  assert(
    numReply.success && numReply.value === "Female",
    "Numeric reply '2' maps to 'Female'"
  );

  const badReply = parseAndValidateBotFieldReply(selectField, "99");
  assert(!badReply.success, "Out-of-range SELECT reply rejected");

  // Mock NUMBER field
  const numField = {
    id: "f2",
    serviceVersionId: "v1",
    fieldKey: "annual_income",
    label: "Annual Income",
    fieldType: FieldType.NUMBER,
    isRequired: true,
    options: null,
    validationRules: { min: 1000 },
    displayOrder: 2,
  };

  const validNum = parseAndValidateBotFieldReply(numField, "150000");
  assert(
    validNum.success && validNum.value === 150000,
    "Valid number reply coerced and accepted"
  );
  const badNum = parseAndValidateBotFieldReply(numField, "abc");
  assert(!badNum.success, "Non-numeric reply rejected for NUMBER field");

  // Mock Document prompt
  const docPrompt = formatDocumentPrompt(
    {
      id: "d1",
      serviceVersionId: "v1",
      documentKey: "photo",
      label: "Passport Size Photo",
      description: "Clear front photo",
      isRequired: true,
      allowedMimeTypes: ["image/jpeg", "image/png"],
      maxSizeBytes: 300 * 1024,
      maxFileCount: 1,
    },
    0,
    2
  );
  assert(
    docPrompt.includes("JPG / PNG") && docPrompt.includes("300 KB"),
    "Document prompt displays friendly file formats and size"
  );
}

testWhatsAppBotHelpers();
