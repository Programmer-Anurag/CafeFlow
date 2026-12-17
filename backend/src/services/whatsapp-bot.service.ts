import { prisma } from "../config/prisma.js";
import {
  buildFieldZodSchema,
  extractAllowedOptionValues,
} from "../validators/service-fields.validator.js";
import {
  DocumentServiceError,
  saveRequestDocument,
  UploadableFileInput,
} from "./document.service.js";
import { normalizeWhatsAppPhone } from "./whatsapp-api.service.js";
import {
  FieldType,
  RequestDocumentType,
  RequestSource,
  RequestStatus,
  WhatsappBotStep,
} from "../generated/prisma/enums.js";
import {
  DocumentRequirement,
  ServiceField,
} from "../generated/prisma/client.js";

export interface IncomingWhatsAppMessage {
  phone: string;
  text?: string;
  media?: UploadableFileInput;
}

export interface WhatsAppBotResponse {
  reply: string;
  step: WhatsappBotStep;
  requestId?: string | null;
}

function formatMimeList(mimes: string[]): string {
  const labels = Array.from(
    new Set(
      mimes.map((m) => {
        const lower = m.toLowerCase();
        if (lower === "application/pdf") return "PDF";
        if (lower === "image/jpeg" || lower === "image/jpg") return "JPG";
        if (lower === "image/png") return "PNG";
        return m;
      })
    )
  );
  return labels.join(" / ") || "PDF / JPG / PNG";
}

function formatSizeLimit(bytes: number): string {
  const kb = Math.round(bytes / 1024);
  if (kb >= 1024) {
    const mb = kb / 1024;
    return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
  }
  return `${kb} KB`;
}

/**
 * Formats a clear WhatsApp prompt for a single dynamic ServiceField.
 */
export function formatFieldPrompt(
  field: ServiceField,
  index: number,
  total: number
): string {
  const reqTag = field.isRequired ? "" : " _(Optional — reply SKIP to skip)_";
  let prompt = `📝 *Question ${index + 1} of ${total}*\nPlease enter *${field.label}*${reqTag}:`;

  if (field.fieldType === FieldType.DATE) {
    prompt += `\n_(Format: YYYY-MM-DD, e.g. 2001-08-15)_`;
  } else if (field.fieldType === FieldType.PHONE) {
    prompt += `\n_(10-digit mobile number)_`;
  } else if (
    field.fieldType === FieldType.SELECT ||
    field.fieldType === FieldType.RADIO
  ) {
    const options = extractAllowedOptionValues(field.options);
    if (options.length > 0) {
      const list = options.map((opt, idx) => `${idx + 1}. ${opt}`).join("\n");
      prompt += `\n\nReply with the option number or text:\n${list}`;
    }
  } else if (field.fieldType === FieldType.CHECKBOX) {
    const options = extractAllowedOptionValues(field.options);
    if (options.length > 0) {
      const list = options.map((opt, idx) => `${idx + 1}. ${opt}`).join("\n");
      prompt += `\n\nReply with option numbers separated by comma (e.g. 1, 2):\n${list}`;
    } else {
      prompt += `\n_(Reply YES or NO)_`;
    }
  }

  return prompt;
}

/**
 * Formats a clear WhatsApp prompt for a single DocumentRequirement.
 */
export function formatDocumentPrompt(
  doc: DocumentRequirement,
  index: number,
  total: number
): string {
  const reqTag = doc.isRequired
    ? "*(Required)*"
    : "*(Optional — reply SKIP to skip)*";
  const formats = formatMimeList(doc.allowedMimeTypes);
  const maxSize = formatSizeLimit(doc.maxSizeBytes);

  let text = `📎 *Document ${index + 1} of ${total}* ${reqTag}\nPlease send a clear photo or file for *${doc.label}*.`;
  if (doc.description) {
    text += `\n_${doc.description}_`;
  }
  text += `\n• Allowed: ${formats}\n• Max size: ${maxSize}`;
  return text;
}

/**
 * Parses and validates a WhatsApp text reply against a single ServiceField definition.
 */
export function parseAndValidateBotFieldReply(
  field: ServiceField,
  rawReply: string
): { success: true; value: unknown } | { success: false; error: string } {
  const trimmed = rawReply.trim();

  if (!field.isRequired && trimmed.toUpperCase() === "SKIP") {
    return { success: true, value: null };
  }

  let candidate: unknown = trimmed;

  if (
    field.fieldType === FieldType.SELECT ||
    field.fieldType === FieldType.RADIO
  ) {
    const options = extractAllowedOptionValues(field.options);
    const num = Number(trimmed);
    if (
      /^\d+$/.test(trimmed) &&
      num >= 1 &&
      num <= options.length &&
      options[num - 1] !== undefined
    ) {
      candidate = options[num - 1];
    }
  } else if (field.fieldType === FieldType.CHECKBOX) {
    const options = extractAllowedOptionValues(field.options);
    if (options.length > 0) {
      const parts = trimmed
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
      candidate = parts.map((p) => {
        const num = Number(p);
        if (/^\d+$/.test(p) && num >= 1 && num <= options.length) {
          return options[num - 1]!;
        }
        return p;
      });
    } else {
      const lower = trimmed.toLowerCase();
      if (["yes", "y", "ha", "haan", "true", "1"].includes(lower)) {
        candidate = true;
      } else if (["no", "n", "na", "nahi", "false", "0"].includes(lower)) {
        candidate = false;
      }
    }
  }

  const schema = buildFieldZodSchema({
    fieldKey: field.fieldKey,
    label: field.label,
    fieldType: field.fieldType,
    isRequired: field.isRequired,
    options: field.options,
    validationRules: field.validationRules,
    displayOrder: field.displayOrder,
  });

  const parsed = schema.safeParse(candidate);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message || `Invalid input for ${field.label}.`,
    };
  }

  return { success: true, value: parsed.data ?? null };
}

function sortDocumentRequirements(
  docs: DocumentRequirement[]
): DocumentRequirement[] {
  return [...docs].sort((a, b) => {
    if (a.isRequired !== b.isRequired) return a.isRequired ? -1 : 1;
    return a.label.localeCompare(b.label);
  });
}

async function getPublishedServicesMenu() {
  return prisma.service.findMany({
    where: {
      isActive: true,
      category: { is: { isActive: true } },
      versions: { some: { isPublished: true } },
    },
    orderBy: { name: "asc" },
    include: {
      versions: {
        where: { isPublished: true },
        orderBy: { versionNumber: "desc" },
        take: 1,
      },
    },
  });
}

async function showServicesMenu(phone: string): Promise<WhatsAppBotResponse> {
  const services = await getPublishedServicesMenu();

  await prisma.whatsappSession.upsert({
    where: { phone },
    update: {
      step: WhatsappBotStep.SELECT_SERVICE,
      serviceVersionId: null,
      fullName: null,
      collectedFields: {},
      currentFieldIndex: 0,
      activeRequestId: null,
      currentDocIndex: 0,
    },
    create: {
      phone,
      step: WhatsappBotStep.SELECT_SERVICE,
      collectedFields: {},
    },
  });

  if (services.length === 0) {
    return {
      step: WhatsappBotStep.IDLE,
      reply:
        "🙏 Namaste! No online services are currently active. Please check back later or visit our cyber cafe.",
    };
  }

  const lines = services.map((s, idx) => `${idx + 1}. ${s.name}`).join("\n");
  return {
    step: WhatsappBotStep.SELECT_SERVICE,
    reply: `🙏 *Namaste! Welcome to Jan Seva Kendra.*\n\nWhich service would you like to apply for? Reply with the number:\n\n${lines}\n\n_(Reply *STATUS* anytime to check your applications, or *CANCEL* to restart.)_`,
  };
}

async function showCustomerRequestStatus(
  phone: string,
  currentStep: WhatsappBotStep
): Promise<WhatsAppBotResponse> {
  const requests = await prisma.serviceRequest.findMany({
    where: {
      customer: { phone },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
    include: {
      serviceVersion: {
        include: {
          service: { select: { name: true } },
        },
      },
      documents: {
        select: { id: true, verificationStatus: true },
      },
    },
  });

  if (requests.length === 0) {
    return {
      step: currentStep,
      reply:
        "No applications found for your mobile number yet. Reply *HI* to start a new application!",
    };
  }

  const summary = requests
    .map(
      (r, idx) =>
        `${idx + 1}. *${r.serviceVersion.service.name}* (#${r.id.slice(0, 8).toUpperCase()})\n   Status: *${r.requestStatus.replace(/_/g, " ")}* • Docs: ${r.documents.length}`
    )
    .join("\n\n");

  return {
    step: currentStep,
    reply: `📋 *Your Recent Applications:*\n\n${summary}\n\nReply *HI* to start a new application.`,
  };
}

async function createRequestFromBotSession(params: {
  phone: string;
  fullName: string;
  serviceVersionId: string;
  serviceName: string;
  serviceSlug: string;
  versionNumber: number;
  fields: ServiceField[];
  collectedFields: Record<string, unknown>;
  docRequirements: DocumentRequirement[];
}): Promise<WhatsAppBotResponse> {
  const {
    phone,
    fullName,
    serviceVersionId,
    serviceName,
    serviceSlug,
    versionNumber,
    fields,
    collectedFields,
    docRequirements,
  } = params;

  const createdRequest = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: {
        fullName_phone: { fullName, phone },
      },
      update: {},
      create: {
        fullName,
        phone,
      },
    });

    const req = await tx.serviceRequest.create({
      data: {
        customerId: customer.id,
        serviceVersionId,
        source: RequestSource.ONLINE,
        requestStatus: RequestStatus.CREATED,
        notes: "Submitted via WhatsApp Bot",
      },
    });

    for (const field of fields) {
      const val = collectedFields[field.fieldKey] ?? null;
      await tx.requestFieldValue.create({
        data: {
          requestId: req.id,
          fieldKey: field.fieldKey,
          fieldLabelSnapshot: field.label,
          value: (val === undefined ? null : val) as object,
        },
      });
    }

    await tx.requestHistory.create({
      data: {
        requestId: req.id,
        eventType: "REQUEST_CREATED",
        newState: {
          status: RequestStatus.CREATED,
          source: RequestSource.ONLINE,
          channel: "WHATSAPP_BOT",
          serviceName,
          serviceSlug,
          versionNumber,
        },
        note: "Service request submitted via WhatsApp Bot.",
      },
    });

    return req;
  });

  if (docRequirements.length === 0) {
    await prisma.whatsappSession.update({
      where: { phone },
      data: {
        step: WhatsappBotStep.IDLE,
        serviceVersionId: null,
        fullName: null,
        collectedFields: {},
        currentFieldIndex: 0,
        activeRequestId: null,
        currentDocIndex: 0,
      },
    });

    return {
      step: WhatsappBotStep.IDLE,
      requestId: createdRequest.id,
      reply: `🎉 *Application Submitted Successfully!*\n\nService: *${serviceName}*\nReference No: *#${createdRequest.id.slice(0, 8).toUpperCase()}*\n\nOur cyber cafe team will review your request shortly. Reply *STATUS* anytime to track progress.`,
    };
  }

  await prisma.whatsappSession.update({
    where: { phone },
    data: {
      step: WhatsappBotStep.COLLECT_DOCUMENTS,
      activeRequestId: createdRequest.id,
      currentDocIndex: 0,
    },
  });

  const firstDocPrompt = formatDocumentPrompt(
    docRequirements[0]!,
    0,
    docRequirements.length
  );

  return {
    step: WhatsappBotStep.COLLECT_DOCUMENTS,
    requestId: createdRequest.id,
    reply: `✅ *Form Details Saved!* (Ref: #${createdRequest.id.slice(0, 8).toUpperCase()})\n\nNow let's upload your documents one by one.\n\n${firstDocPrompt}`,
  };
}

/**
 * Main conversational state machine for incoming WhatsApp messages.
 */
export async function handleIncomingWhatsAppMessage(
  input: IncomingWhatsAppMessage
): Promise<WhatsAppBotResponse> {
  const phone = normalizeWhatsAppPhone(input.phone);
  const text = (input.text || "").trim();
  const lower = text.toLowerCase();

  const session = await prisma.whatsappSession.upsert({
    where: { phone },
    update: {},
    create: {
      phone,
      step: WhatsappBotStep.IDLE,
      collectedFields: {},
    },
  });

  // Global reset / greeting commands
  if (
    ["hi", "hello", "namaste", "menu", "start", "apply", "reset", "cancel"].includes(
      lower
    )
  ) {
    return showServicesMenu(phone);
  }

  if (lower === "status") {
    return showCustomerRequestStatus(phone, session.step);
  }

  // Step 1: IDLE -> show menu
  if (session.step === WhatsappBotStep.IDLE) {
    return showServicesMenu(phone);
  }

  // Step 2: SELECT_SERVICE
  if (session.step === WhatsappBotStep.SELECT_SERVICE) {
    const services = await getPublishedServicesMenu();
    let chosen = null as (typeof services)[number] | null;

    if (/^\d+$/.test(text)) {
      const idx = Number(text) - 1;
      if (idx >= 0 && idx < services.length) {
        chosen = services[idx]!;
      }
    } else if (text.length > 0) {
      chosen =
        services.find(
          (s) =>
            s.slug.toLowerCase() === lower ||
            s.name.toLowerCase().includes(lower)
        ) || null;
    }

    if (!chosen || chosen.versions.length === 0) {
      const list = services
        .map((s, idx) => `${idx + 1}. ${s.name}`)
        .join("\n");
      return {
        step: WhatsappBotStep.SELECT_SERVICE,
        reply: `Please reply with a valid number from the list:\n\n${list}`,
      };
    }

    const activeVersion = chosen.versions[0]!;

    await prisma.whatsappSession.update({
      where: { phone },
      data: {
        step: WhatsappBotStep.ASK_FULL_NAME,
        serviceVersionId: activeVersion.id,
        collectedFields: {},
        currentFieldIndex: 0,
      },
    });

    return {
      step: WhatsappBotStep.ASK_FULL_NAME,
      reply: `Great! You selected *${chosen.name}*.\n\nFirst, please type the *Applicant's Full Name*:`,
    };
  }

  // Load bound serviceVersion for subsequent steps
  if (!session.serviceVersionId) {
    return showServicesMenu(phone);
  }

  const version = await prisma.serviceVersion.findUnique({
    where: { id: session.serviceVersionId },
    include: {
      service: true,
      fields: { orderBy: { displayOrder: "asc" } },
      documentRequirements: true,
    },
  });

  if (!version) {
    return showServicesMenu(phone);
  }

  const sortedDocs = sortDocumentRequirements(version.documentRequirements);

  // Step 3: ASK_FULL_NAME
  if (session.step === WhatsappBotStep.ASK_FULL_NAME) {
    if (!text || text.length < 2) {
      return {
        step: WhatsappBotStep.ASK_FULL_NAME,
        reply: "Please enter the applicant's full name (at least 2 characters).",
      };
    }

    if (version.fields.length === 0) {
      return createRequestFromBotSession({
        phone,
        fullName: text,
        serviceVersionId: version.id,
        serviceName: version.service.name,
        serviceSlug: version.service.slug,
        versionNumber: version.versionNumber,
        fields: [],
        collectedFields: {},
        docRequirements: sortedDocs,
      });
    }

    await prisma.whatsappSession.update({
      where: { phone },
      data: {
        step: WhatsappBotStep.COLLECT_FIELDS,
        fullName: text,
        collectedFields: {},
        currentFieldIndex: 0,
      },
    });

    const firstPrompt = formatFieldPrompt(
      version.fields[0]!,
      0,
      version.fields.length
    );

    return {
      step: WhatsappBotStep.COLLECT_FIELDS,
      reply: `Thank you, *${text}*.\n\n${firstPrompt}`,
    };
  }

  // Step 4: COLLECT_FIELDS
  if (session.step === WhatsappBotStep.COLLECT_FIELDS) {
    const fieldIndex = session.currentFieldIndex;
    const currentField = version.fields[fieldIndex];

    if (!currentField) {
      return createRequestFromBotSession({
        phone,
        fullName: session.fullName || "Applicant",
        serviceVersionId: version.id,
        serviceName: version.service.name,
        serviceSlug: version.service.slug,
        versionNumber: version.versionNumber,
        fields: version.fields,
        collectedFields: (session.collectedFields || {}) as Record<
          string,
          unknown
        >,
        docRequirements: sortedDocs,
      });
    }

    if (!text) {
      return {
        step: WhatsappBotStep.COLLECT_FIELDS,
        reply: `Please send a text answer for *${currentField.label}*.`,
      };
    }

    const validation = parseAndValidateBotFieldReply(currentField, text);
    if (!validation.success) {
      return {
        step: WhatsappBotStep.COLLECT_FIELDS,
        reply: `⚠️ ${validation.error}\n\nPlease try again:\n${formatFieldPrompt(
          currentField,
          fieldIndex,
          version.fields.length
        )}`,
      };
    }

    const updatedFields = {
      ...((session.collectedFields || {}) as Record<string, unknown>),
      [currentField.fieldKey]: validation.value,
    };

    const nextIndex = fieldIndex + 1;
    if (nextIndex < version.fields.length) {
      await prisma.whatsappSession.update({
        where: { phone },
        data: {
          collectedFields: updatedFields as object,
          currentFieldIndex: nextIndex,
        },
      });

      const nextPrompt = formatFieldPrompt(
        version.fields[nextIndex]!,
        nextIndex,
        version.fields.length
      );
      return {
        step: WhatsappBotStep.COLLECT_FIELDS,
        reply: nextPrompt,
      };
    }

    // All fields collected -> create ServiceRequest and begin document collection
    return createRequestFromBotSession({
      phone,
      fullName: session.fullName || "Applicant",
      serviceVersionId: version.id,
      serviceName: version.service.name,
      serviceSlug: version.service.slug,
      versionNumber: version.versionNumber,
      fields: version.fields,
      collectedFields: updatedFields,
      docRequirements: sortedDocs,
    });
  }

  // Step 5: COLLECT_DOCUMENTS
  if (session.step === WhatsappBotStep.COLLECT_DOCUMENTS) {
    if (!session.activeRequestId) {
      return showServicesMenu(phone);
    }

    const docIndex = session.currentDocIndex;
    const currentDoc = sortedDocs[docIndex];

    if (!currentDoc) {
      await prisma.whatsappSession.update({
        where: { phone },
        data: {
          step: WhatsappBotStep.IDLE,
          serviceVersionId: null,
          fullName: null,
          collectedFields: {},
          currentFieldIndex: 0,
          activeRequestId: null,
          currentDocIndex: 0,
        },
      });

      return {
        step: WhatsappBotStep.IDLE,
        requestId: session.activeRequestId,
        reply: `🎉 *All Done!* Your application (#${session.activeRequestId.slice(0, 8).toUpperCase()}) is submitted for review.\n\nReply *STATUS* anytime to check updates.`,
      };
    }

    const finishOrNextDoc = async (prefixMsg: string): Promise<WhatsAppBotResponse> => {
      const nextDocIndex = docIndex + 1;
      if (nextDocIndex < sortedDocs.length) {
        await prisma.whatsappSession.update({
          where: { phone },
          data: { currentDocIndex: nextDocIndex },
        });

        const nextPrompt = formatDocumentPrompt(
          sortedDocs[nextDocIndex]!,
          nextDocIndex,
          sortedDocs.length
        );
        return {
          step: WhatsappBotStep.COLLECT_DOCUMENTS,
          requestId: session.activeRequestId,
          reply: `${prefixMsg}\n\n${nextPrompt}`,
        };
      }

      const completedRequestId = session.activeRequestId!;
      await prisma.whatsappSession.update({
        where: { phone },
        data: {
          step: WhatsappBotStep.IDLE,
          serviceVersionId: null,
          fullName: null,
          collectedFields: {},
          currentFieldIndex: 0,
          activeRequestId: null,
          currentDocIndex: 0,
        },
      });

      return {
        step: WhatsappBotStep.IDLE,
        requestId: completedRequestId,
        reply: `${prefixMsg}\n\n🎉 *All Done! Your application is complete and sent to our cyber cafe operator.*\nReference No: *#${completedRequestId.slice(0, 8).toUpperCase()}*\n\nReply *STATUS* anytime to track progress or *HI* to apply for another service.`,
      };
    };

    // Allow skipping optional documents
    if (!input.media && lower === "skip") {
      if (currentDoc.isRequired) {
        return {
          step: WhatsappBotStep.COLLECT_DOCUMENTS,
          requestId: session.activeRequestId,
          reply: `⚠️ *${currentDoc.label}* is required and cannot be skipped.\n\nPlease send a photo or PDF file for *${currentDoc.label}*.`,
        };
      }
      return finishOrNextDoc(`⏭️ Skipped *${currentDoc.label}*.`);
    }

    if (!input.media) {
      return {
        step: WhatsappBotStep.COLLECT_DOCUMENTS,
        requestId: session.activeRequestId,
        reply: `Please attach and send a photo or PDF file for *${currentDoc.label}*${
          currentDoc.isRequired ? "" : " (or reply *SKIP*)"
        }.\n\n• Allowed: ${formatMimeList(currentDoc.allowedMimeTypes)}\n• Max size: ${formatSizeLimit(currentDoc.maxSizeBytes)}`,
      };
    }

    try {
      await saveRequestDocument({
        requestId: session.activeRequestId,
        documentKey: currentDoc.documentKey,
        file: input.media,
        documentRequirements: version.documentRequirements,
        documentType: RequestDocumentType.CUSTOMER_UPLOAD,
        notePrefix: "WhatsApp Bot",
      });

      return finishOrNextDoc(`✅ *${currentDoc.label}* received and saved!`);
    } catch (err) {
      if (err instanceof DocumentServiceError) {
        return {
          step: WhatsappBotStep.COLLECT_DOCUMENTS,
          requestId: session.activeRequestId,
          reply: `⚠️ ${err.message}\n\nPlease send a valid file for *${currentDoc.label}*.`,
        };
      }
      throw err;
    }
  }

  return showServicesMenu(phone);
}
