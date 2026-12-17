/**
 * Normalizes an incoming WhatsApp phone number (e.g., "919876543210", "+91 98765 43210")
 * into a 10-digit Indian mobile number when applicable.
 */
export function normalizeWhatsAppPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return digits.slice(1);
  }
  return digits;
}

/**
 * Formats a 10-digit Indian mobile number for Meta Cloud API (e.g., "919876543210").
 */
export function toMetaWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

export interface WhatsAppSendResult {
  delivered: boolean;
  simulated: boolean;
  messageId?: string;
}

/**
 * Sends a text message using the Meta WhatsApp Cloud API if credentials are configured.
 * Falls back cleanly to simulated mode during local development without Meta tokens.
 */
export async function sendWhatsAppTextMessage(
  toPhone: string,
  body: string
): Promise<WhatsAppSendResult> {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!accessToken || !phoneNumberId) {
    return { delivered: false, simulated: true };
  }

  const endpoint = `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: toMetaWhatsAppNumber(toPhone),
      type: "text",
      text: { body },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "Unknown Graph API error");
    console.error("[WhatsApp Cloud API] Send failed:", response.status, errText);
    return { delivered: false, simulated: false };
  }

  const data = (await response.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
  };

  return {
    delivered: true,
    simulated: false,
    messageId: data.messages?.[0]?.id,
  };
}

/**
 * Downloads a media file (photo or PDF) from Meta WhatsApp Cloud API by mediaId.
 */
export async function downloadWhatsAppMedia(
  mediaId: string,
  fallbackFilename?: string
): Promise<{
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
} | null> {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!accessToken) {
    return null;
  }

  const metaRes = await fetch(`https://graph.facebook.com/v21.0/${mediaId}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!metaRes.ok) {
    console.error("[WhatsApp Cloud API] Media lookup failed:", metaRes.status);
    return null;
  }

  const metaData = (await metaRes.json()) as {
    url?: string;
    mime_type?: string;
  };

  if (!metaData.url) return null;

  const fileRes = await fetch(metaData.url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!fileRes.ok) {
    console.error("[WhatsApp Cloud API] Media download failed:", fileRes.status);
    return null;
  }

  const arrayBuffer = await fileRes.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const mimetype =
    metaData.mime_type ||
    fileRes.headers.get("content-type") ||
    "application/octet-stream";

  const ext =
    mimetype === "application/pdf"
      ? ".pdf"
      : mimetype === "image/png"
        ? ".png"
        : ".jpg";

  return {
    originalname: fallbackFilename || `whatsapp-upload-${Date.now()}${ext}`,
    mimetype,
    size: buffer.length,
    buffer,
  };
}
