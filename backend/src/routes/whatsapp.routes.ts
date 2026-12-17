import { Router, Request, Response } from "express";
import { upload } from "../middleware/upload.middleware.js";
import { handleIncomingWhatsAppMessage } from "../services/whatsapp-bot.service.js";
import {
  downloadWhatsAppMedia,
  sendWhatsAppTextMessage,
} from "../services/whatsapp-api.service.js";

const router = Router();

/**
 * GET /api/webhooks/whatsapp
 * Meta WhatsApp Cloud API webhook verification handshake.
 */
router.get("/", (req: Request, res: Response) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  const expectedToken =
    process.env.WHATSAPP_VERIFY_TOKEN || "cybercafe_whatsapp_verify";

  if (mode === "subscribe" && token === expectedToken) {
    return res.status(200).send(challenge);
  }

  return res.status(403).json({
    success: false,
    message: "WhatsApp webhook verification failed.",
  });
});

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          from?: string;
          type?: string;
          text?: { body?: string };
          image?: { id?: string; mime_type?: string };
          document?: { id?: string; filename?: string; mime_type?: string };
        }>;
      };
    }>;
  }>;
}

/**
 * POST /api/webhooks/whatsapp
 * Receives incoming text & media messages from Meta WhatsApp Cloud API.
 */
router.post("/", async (req: Request, res: Response) => {
  try {
    const body = req.body as MetaWebhookPayload;
    const messages =
      body?.entry?.[0]?.changes?.[0]?.value?.messages || [];

    for (const msg of messages) {
      if (!msg.from) continue;

      let mediaFile:
        | {
            originalname: string;
            mimetype: string;
            size: number;
            buffer: Buffer;
          }
        | undefined;

      if (msg.type === "image" && msg.image?.id) {
        const downloaded = await downloadWhatsAppMedia(msg.image.id);
        if (downloaded) mediaFile = downloaded;
      } else if (msg.type === "document" && msg.document?.id) {
        const downloaded = await downloadWhatsAppMedia(
          msg.document.id,
          msg.document.filename
        );
        if (downloaded) mediaFile = downloaded;
      }

      const result = await handleIncomingWhatsAppMessage({
        phone: msg.from,
        text: msg.text?.body,
        media: mediaFile,
      });

      await sendWhatsAppTextMessage(msg.from, result.reply);
    }

    // Meta requires HTTP 200 acknowledgement quickly
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("[WhatsApp Webhook] Processing failed:", error);
    return res.status(200).json({ success: false });
  }
});

/**
 * POST /api/webhooks/whatsapp/simulate
 * Local testing & simulator endpoint accepting JSON or multipart/form-data (with file upload).
 */
router.post(
  "/simulate",
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      const phone =
        typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
      const text =
        typeof req.body?.text === "string" ? req.body.text : undefined;

      if (!phone || phone.replace(/\D/g, "").length < 10) {
        return res.status(400).json({
          success: false,
          message: "A valid 10-digit mobile number (phone) is required.",
        });
      }

      const media = req.file
        ? {
            originalname: req.file.originalname,
            mimetype: req.file.mimetype,
            size: req.file.size,
            buffer: req.file.buffer,
          }
        : undefined;

      const result = await handleIncomingWhatsAppMessage({
        phone,
        text,
        media,
      });

      return res.status(200).json({
        success: true,
        data: result,
      });
    } catch (error) {
      console.error("[WhatsApp Simulator] Error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to process simulated WhatsApp message.",
      });
    }
  }
);

export default router;
