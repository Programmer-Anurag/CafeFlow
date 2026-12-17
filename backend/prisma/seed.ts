import {prisma} from "../src/config/prisma.js"
import { UserRole,FieldType } from "../src/generated/prisma/enums.js";
import {hashPassword} from "../src/utils/password.js"

async function main() {
  console.log("[Seed] Starting development seed...");

  // 1. Create the initial owner if it does not exist.
  const defaultPasswordHash = await hashPassword("Operator@123456");

  const owner = await prisma.user.upsert({
    where: { email: "operator@cybercafe.local" },
    update: {},
    create: {
      name: "Cyber Cafe Operator",
      email: "operator@cybercafe.local",
      phone: "9876543210",
      passwordHash: defaultPasswordHash,
      role: UserRole.OWNER,
      isActive: true,
    },
  });

  console.log(`[Seed] Owner ready: ${owner.email}`);

  // 2. Create the service category.
  const certificateCategory = await prisma.serviceCategory.upsert({
    where: { slug: "certificates" },
    update: {
      name: "Certificates",
      isActive: true,
    },
    create: {
      name: "Certificates",
      slug: "certificates",
      isActive: true,
    },
  });

  // 3. Reusable helper for creating a service and its initial version.
  async function seedCertificateService(data: {
    name: string;
    slug: string;
    description: string;
    notes: string;
    fields: {
      fieldKey: string;
      label: string;
      fieldType: FieldType;
      isRequired: boolean;
      displayOrder: number;
    }[];
    documents: {
      documentKey: string;
      label: string;
      isRequired: boolean;
      allowedMimeTypes: string[];
      maxSizeBytes: number;
    }[];
  }) {
    const service = await prisma.service.upsert({
      where: { slug: data.slug },
      update: {
        name: data.name,
        description: data.description,
        categoryId: certificateCategory.id,
        isActive: true,
      },
      create: {
        name: data.name,
        slug: data.slug,
        description: data.description,
        categoryId: certificateCategory.id,
        isActive: true,
      },
    });

    // The compound unique key is serviceId + versionNumber.
    const version = await prisma.serviceVersion.upsert({
      where: {
        serviceId_versionNumber: {
          serviceId: service.id,
          versionNumber: 1,
        },
      },
      update: {
        notes: data.notes,
        createdByUserId: owner.id,
      },
      create: {
        serviceId: service.id,
        versionNumber: 1,
        isPublished: true,
        notes: data.notes,
        createdByUserId: owner.id,
      },
    });

    // Ensure the initial version is published.
    // This seed only manages version 1; later publishing should
    // use a transaction to unpublish the previous version.
    await prisma.serviceVersion.update({
      where: { id: version.id },
      data: { isPublished: true },
    });

    // Upsert fields so rerunning the seed does not create duplicates.
    for (const field of data.fields) {
      await prisma.serviceField.upsert({
        where: {
          serviceVersionId_fieldKey: {
            serviceVersionId: version.id,
            fieldKey: field.fieldKey,
          },
        },
        update: {
          label: field.label,
          fieldType: field.fieldType,
          isRequired: field.isRequired,
          displayOrder: field.displayOrder,
        },
        create: {
          serviceVersionId: version.id,
          ...field,
        },
      });
    }

    // Upsert document requirements.
    for (const document of data.documents) {
      await prisma.documentRequirement.upsert({
        where: {
          serviceVersionId_documentKey: {
            serviceVersionId: version.id,
            documentKey: document.documentKey,
          },
        },
        update: {
          label: document.label,
          isRequired: document.isRequired,
          allowedMimeTypes: document.allowedMimeTypes,
          maxSizeBytes: document.maxSizeBytes,
        },
        create: {
          serviceVersionId: version.id,
          ...document,
        },
      });
    }

    console.log(`[Seed] Service ready: ${service.name}`);
  }

  const commonDocumentTypes = [
    "application/pdf",
    "image/jpeg",
    "image/png",
  ];

  // 4. Income Certificate.
  await seedCertificateService({
    name: "Income Certificate (आय प्रमाण पत्र)",
    slug: "income-certificate",
    description:
      "Assistance with an UP income certificate application.",
    notes:
      "Initial development version. Verify fields and documents against current official requirements.",
    fields: [
      {
        fieldKey: "applicant_name",
        label: "Applicant Full Name (आवेदक का नाम)",
        fieldType: FieldType.TEXT,
        isRequired: true,
        displayOrder: 1,
      },
      {
        fieldKey: "father_husband_name",
        label: "Father / Husband Name (पिता / पति का नाम)",
        fieldType: FieldType.TEXT,
        isRequired: true,
        displayOrder: 2,
      },
      {
        fieldKey: "annual_income",
        label: "Estimated Family Annual Income (वार्षिक आय)",
        fieldType: FieldType.NUMBER,
        isRequired: true,
        displayOrder: 3,
      },
      {
        fieldKey: "tehsil",
        label: "Tehsil / Block (तहसील / ब्लॉक)",
        fieldType: FieldType.TEXT,
        isRequired: true,
        displayOrder: 4,
      },
    ],
    documents: [
      {
        documentKey: "aadhaar_card",
        label: "Aadhaar Card (आधार कार्ड)",
        isRequired: true,
        allowedMimeTypes: commonDocumentTypes,
        maxSizeBytes: 2 * 1024 * 1024,
      },
      {
        documentKey: "photo",
        label: "Passport Size Photograph (पासपोर्ट साइज फोटो)",
        isRequired: true,
        allowedMimeTypes: ["image/jpeg", "image/png"],
        maxSizeBytes: 300 * 1024,
      },
      {
        documentKey: "salary_slip_or_affidavit",
        label: "Salary Slip / Income Affidavit",
        isRequired: true,
        allowedMimeTypes: commonDocumentTypes,
        maxSizeBytes: 2 * 1024 * 1024,
      },
    ],
  });

  // 5. Caste Certificate.
  await seedCertificateService({
    name: "Caste Certificate (जाति प्रमाण पत्र)",
    slug: "caste-certificate",
    description:
      "Assistance with a caste certificate application in UP.",
    notes:
      "Initial development version. Verify fields and documents against current official requirements.",
    fields: [
      {
        fieldKey: "applicant_name",
        label: "Applicant Full Name (आवेदक का नाम)",
        fieldType: FieldType.TEXT,
        isRequired: true,
        displayOrder: 1,
      },
      {
        fieldKey: "caste_subcaste",
        label: "Caste / Sub-caste (जाति / उपजाति)",
        fieldType: FieldType.TEXT,
        isRequired: true,
        displayOrder: 2,
      },
    ],
    documents: [
      {
        documentKey: "aadhaar_card",
        label: "Aadhaar Card (आधार कार्ड)",
        isRequired: true,
        allowedMimeTypes: commonDocumentTypes,
        maxSizeBytes: 2 * 1024 * 1024,
      },
      {
        documentKey: "self_declaration",
        label: "Self Declaration (स्वप्रमाणित घोषणा पत्र)",
        isRequired: true,
        allowedMimeTypes: commonDocumentTypes,
        maxSizeBytes: 2 * 1024 * 1024,
      },
    ],
  });

  console.log("[Seed] Completed successfully.");
}

main()
  .catch((error) => {
    console.error("[Seed] Failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
