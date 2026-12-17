"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError, sendCustomerOtp, verifyCustomerOtp } from "@/lib/api";

function CustomerLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/dashboard";

  const [step, setStep] = useState<"PHONE" | "OTP">("PHONE");
  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const otpFormRef = useRef<HTMLFormElement>(null);
  const otpInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const stopWebOtp = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  const startWebOtp = async () => {
    if (typeof window === "undefined" || !("OTPCredential" in window)) {
      return;
    }
    stopWebOtp();
    const ac = new AbortController();
    abortControllerRef.current = ac;

    try {
      const cred = (await navigator.credentials.get({
        otp: { transport: ["sms"] },
        signal: ac.signal,
      } as CredentialRequestOptions)) as { code?: string } | null;

      if (cred?.code) {
        setOtp(cred.code);
        otpFormRef.current?.requestSubmit();
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
    }
  };

  useEffect(() => {
    if (step !== "OTP") return;
    if (typeof window === "undefined" || !("OTPCredential" in window)) {
      return;
    }

    const ac = new AbortController();
    abortControllerRef.current = ac;

    navigator.credentials
      .get({
        otp: { transport: ["sms"] },
        signal: ac.signal,
      } as CredentialRequestOptions)
      .then((cred) => {
        const otpCred = cred as { code?: string } | null;
        if (otpCred?.code) {
          setOtp(otpCred.code);
          otpFormRef.current?.requestSubmit();
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.name === "AbortError") return;
      });

    return () => {
      ac.abort();
      if (abortControllerRef.current === ac) {
        abortControllerRef.current = null;
      }
    };
  }, [step]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setError("Please enter a valid 10-digit Indian mobile number.");
      return;
    }

    try {
      setBusy(true);
      const res = await sendCustomerOtp(phone.trim());
      setDevOtp(res.devOtp || null);
      setCooldown(60);
      setStep("OTP");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to send OTP."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || busy) return;
    setError(null);
    try {
      setBusy(true);
      const res = await sendCustomerOtp(phone.trim());
      setDevOtp(res.devOtp || null);
      setCooldown(60);
      startWebOtp();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Failed to resend OTP."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    stopWebOtp();
    setError(null);

    if (fullName.trim().length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setError("Please enter the 6-digit OTP code.");
      return;
    }

    try {
      setBusy(true);
      await verifyCustomerOtp({
        phone: phone.trim(),
        otp: otp.trim(),
        fullName: fullName.trim(),
      });
      router.push(nextPath);
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "OTP verification failed."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <span className="inline-flex rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-900 border border-blue-200">
          OTP-First Customer Access
        </span>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">
          Customer Phone Verification
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Verify your mobile number to submit service requests and track your
          documents. Multiple family profiles can share one mobile number.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
          >
            ⚠ {error}
          </div>
        )}

        {step === "PHONE" ? (
          <form method="POST" onSubmit={handleSendOtp} className="mt-6 space-y-5">
            <div className="flex flex-col">
              <label
                htmlFor="customer-phone"
                className="text-sm font-semibold text-slate-900"
              >
                Mobile Number <span aria-hidden="true" className="text-rose-700">*</span>
              </label>
              <span id="phone-hint" className="mt-0.5 text-xs text-slate-500">
                Enter your 10-digit Indian mobile number (e.g., 9876543210).
              </span>
              <input
                id="customer-phone"
                name="phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={10}
                pattern="[6-9][0-9]{9}"
                required
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                }
                aria-describedby="phone-hint"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="min-h-12 w-full rounded-xl bg-blue-900 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-950 disabled:opacity-60"
            >
              {busy ? "Sending OTP..." : "Send 6-Digit OTP"}
            </button>
          </form>
        ) : (
          <form
            ref={otpFormRef}
            method="POST"
            onSubmit={handleVerifyOtp}
            className="mt-6 space-y-5"
          >
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 border border-slate-200">
              <span>
                Mobile: <strong className="font-mono">{phone}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  stopWebOtp();
                  setStep("PHONE");
                  setError(null);
                }}
                className="font-semibold text-blue-800 hover:underline"
              >
                Change
              </button>
            </div>

            {devOtp && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                <strong>Development Mode OTP:</strong>{" "}
                <span className="font-mono text-sm font-bold">{devOtp}</span>
              </div>
            )}

            <div className="flex flex-col">
              <label
                htmlFor="customer-fullname"
                className="text-sm font-semibold text-slate-900"
              >
                Applicant Full Name{" "}
                <span aria-hidden="true" className="text-rose-700">*</span>
              </label>
              <span id="fullname-hint" className="mt-0.5 text-xs text-slate-500">
                Profile is identified by full name + mobile number.
              </span>
              <input
                id="customer-fullname"
                name="fullName"
                type="text"
                autoComplete="name"
                minLength={2}
                maxLength={100}
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                aria-describedby="fullname-hint"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-slate-900"
              />
            </div>

            <div className="flex flex-col">
              <label
                htmlFor="otp-input"
                className="text-sm font-semibold text-slate-900"
              >
                Verification Code (OTP){" "}
                <span aria-hidden="true" className="text-rose-700">*</span>
              </label>
              {/* Place hint above the input so mobile keyboards and autofill popovers do not cover it */}
              <p id="otp-format-hint" className="mt-0.5 text-xs text-slate-500">
                Enter the 6-digit code sent to your mobile number.
              </p>
              <input
                ref={otpInputRef}
                id="otp-input"
                name="otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                pattern="\d{6}"
                maxLength={6}
                required
                value={otp}
                onChange={(e) =>
                  setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                aria-describedby="otp-format-hint"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-mono text-xl tracking-[0.35em] text-slate-900"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="min-h-12 w-full rounded-xl bg-blue-900 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-950 disabled:opacity-60"
            >
              {busy ? "Verifying..." : "Verify & Continue"}
            </button>

            <div className="text-center">
              <button
                type="button"
                disabled={cooldown > 0 || busy}
                onClick={handleResendOtp}
                className="text-sm font-semibold text-blue-800 hover:underline disabled:text-slate-400 disabled:no-underline"
              >
                {cooldown > 0
                  ? `Resend OTP in ${cooldown}s`
                  : "Resend OTP"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function CustomerLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-4 py-12">
          <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <CustomerLoginForm />
    </Suspense>
  );
}
