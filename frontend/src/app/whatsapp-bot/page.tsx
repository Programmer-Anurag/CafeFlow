"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { sendSimulatedWhatsAppMessage } from "@/lib/api";

interface ChatMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
  attachmentName?: string;
  step?: string;
  requestId?: string | null;
  time: string;
}

export default function WhatsAppBotSimulatorPage() {
  const [phone, setPhone] = useState("9876543210");
  const [inputText, setInputText] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      sender: "bot",
      text: 'Welcome to the Cyber Cafe WhatsApp Bot Simulator! Send "Hi" or tap "Send Hi" below to start applying for a service.',
      time: "Ready",
    },
  ]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestRequestId, setLatestRequestId] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<string>("IDLE");

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = async (opts: { text?: string; file?: File }) => {
    setError(null);
    const cleanPhone = phone.replace(/\D/g, "").slice(0, 10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError("Enter a valid 10-digit Indian mobile number at the top.");
      return;
    }

    const userText = opts.text?.trim();
    if (!userText && !opts.file) return;

    const nowLabel = new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });

    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        sender: "user",
        text: userText || "",
        attachmentName: opts.file?.name,
        time: nowLabel,
      },
    ]);

    try {
      setSending(true);
      const res = await sendSimulatedWhatsAppMessage({
        phone: cleanPhone,
        text: userText,
        file: opts.file,
      });

      setCurrentStep(res.data.step);
      if (res.data.requestId) {
        setLatestRequestId(res.data.requestId);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          sender: "bot",
          text: res.data.reply,
          step: res.data.step,
          requestId: res.data.requestId,
          time: new Date().toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        },
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reach WhatsApp bot."
      );
    } finally {
      setSending(false);
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || sending) return;
    const textToSend = inputText;
    setInputText("");
    await sendMessage({ text: textToSend });
  };

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || sending) return;
    await sendMessage({ file });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            WhatsApp Bot Simulator
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Test the exact WhatsApp conversation flow locally — ask form
            questions, upload documents, and create real requests in the
            database.
          </p>
        </div>

        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-900">
          Step: {currentStep.replace(/_/g, " ")}
        </span>
      </div>

      {/* Simulated Sender Phone Bar */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col">
          <label
            htmlFor="sim-phone"
            className="text-xs font-bold text-slate-700"
          >
            Simulated Citizen WhatsApp Number
          </label>
          <input
            id="sim-phone"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={phone}
            onChange={(e) =>
              setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
            }
            className="mt-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={sending}
            onClick={() => sendMessage({ text: "Hi" })}
            className="min-h-11 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            Send &ldquo;Hi&rdquo;
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => sendMessage({ text: "STATUS" })}
            className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            Check &ldquo;STATUS&rdquo;
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => sendMessage({ text: "CANCEL" })}
            className="min-h-11 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
          >
            Reset
          </button>
        </div>
      </div>

      {latestRequestId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-950">
          <span>
            Active Request Created:{" "}
            <strong className="font-mono">
              #{latestRequestId.slice(0, 8).toUpperCase()}
            </strong>
          </span>
          <Link
            href={`/owner/requests/${latestRequestId}`}
            className="font-bold text-blue-900 underline"
          >
            Inspect in Owner Queue →
          </Link>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          ⚠ {error}
        </div>
      )}

      {/* WhatsApp-style Chat Window */}
      <section
        aria-label="WhatsApp Chat Conversation"
        className="flex h-[500px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#efeae2] shadow-sm"
      >
        <div className="flex items-center gap-3 bg-[#075e54] px-4 py-3 text-white">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-sm font-bold"
          >
            JSK
          </span>
          <div>
            <p className="text-sm font-bold">Jan Seva Kendra Bot</p>
            <p className="text-[11px] text-emerald-100">
              Online • Automated Service Assistant
            </p>
          </div>
        </div>

        <div
          aria-live="polite"
          className="flex-1 space-y-3 overflow-y-auto p-4"
        >
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${
                m.sender === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                  m.sender === "user"
                    ? "rounded-tr-xs bg-[#d9fdd3] text-slate-900"
                    : "rounded-tl-xs bg-white text-slate-900"
                }`}
              >
                {m.attachmentName && (
                  <p className="mb-1 flex items-center gap-1.5 rounded-lg bg-black/5 px-2.5 py-1 text-xs font-semibold">
                    <span aria-hidden="true">📎</span>
                    <span>{m.attachmentName}</span>
                  </p>
                )}
                {m.text && (
                  <p className="whitespace-pre-wrap leading-relaxed">
                    {m.text}
                  </p>
                )}
                <p className="mt-1 text-right text-[10px] text-slate-500">
                  {m.time}
                </p>
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* Message & Attachment Composer */}
        <form
          onSubmit={handleTextSubmit}
          className="flex items-center gap-2 border-t border-slate-300 bg-[#f0f2f5] p-3"
        >
          <label className="inline-flex min-h-12 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              disabled={sending}
              onChange={handleFileAttach}
              className="sr-only"
            />
            <span aria-hidden="true" className="mr-1.5">
              📎
            </span>
            <span>Attach Doc</span>
          </label>

          <label htmlFor="wa-chat-input" className="visually-hidden">
            Type your message
          </label>
          <input
            id="wa-chat-input"
            type="text"
            placeholder="Type your reply (e.g. 1, Rahul, SKIP)..."
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            disabled={sending}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm text-slate-900"
          />

          <button
            type="submit"
            disabled={sending || !inputText.trim()}
            className="min-h-12 shrink-0 rounded-xl bg-[#075e54] px-5 py-2 text-sm font-semibold text-white hover:bg-[#064e46] disabled:opacity-50"
          >
            {sending ? "..." : "Send"}
          </button>
        </form>
      </section>
    </div>
  );
}
