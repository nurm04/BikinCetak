/* eslint-disable @typescript-eslint/no-unused-vars */
"use client";

import { useState, useEffect, useCallback } from "react";
import { Phone, KeyRound, ArrowRight, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import AuthInput from "@/components/ui/AuthInput";
import Alert from "@/components/ui/Alert";
import { requestOtp, verifyOtp } from "@/services/authService";

type Step = "phone" | "otp";

interface OtpSessionDraft {
  step: Step;
  noHp: string;
  isRegistered: boolean;
  resendCount: number;
  cooldownExpiresAt: number;
  info: string;
  expiresAt: number;
}

const MAX_RESEND = 3;
const RESEND_COOLDOWN = 60;
const OTP_TTL_MS = 5 * 60 * 1000;
const STORAGE_KEY = "bikincetak_wa_otp_session_v1";

function clearOtpSession(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Abaikan error akses storage
  }
}

function saveOtpSession(draft: OtpSessionDraft): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Abaikan error akses storage
  }
}

function readOtpSession(): OtpSessionDraft | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<OtpSessionDraft>;
    if (
      !parsed ||
      (parsed.step !== "phone" && parsed.step !== "otp") ||
      typeof parsed.noHp !== "string" ||
      typeof parsed.expiresAt !== "number"
    ) {
      clearOtpSession();
      return null;
    }

    if (Date.now() >= parsed.expiresAt) {
      clearOtpSession();
      return null;
    }

    return {
      step: parsed.step,
      noHp: parsed.noHp,
      isRegistered: Boolean(parsed.isRegistered ?? true),
      resendCount: Number(parsed.resendCount ?? 0),
      cooldownExpiresAt: Number(parsed.cooldownExpiresAt ?? 0),
      info: typeof parsed.info === "string" ? parsed.info : "",
      expiresAt: parsed.expiresAt,
    };
  } catch {
    clearOtpSession();
    return null;
  }
}

export default function LoginFormWA() {
  const router = useRouter();

  const [step, setStep] = useState<Step>("phone");
  const [noHp, setNoHp] = useState<string>("");
  const [isRegistered, setIsRegistered] = useState<boolean>(true);
  const [cooldown, setCooldown] = useState<number>(0);
  const [cooldownExpiresAt, setCooldownExpiresAt] = useState<number>(0);
  const [resendCount, setResendCount] = useState<number>(0);
  const [resendLoading, setResendLoading] = useState<boolean>(false);
  const [otpKey, setOtpKey] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [info, setInfo] = useState<string>("");

  const isResendLimitReached = resendCount >= MAX_RESEND;

  // Pulihkan sesi OTP saat mount / refresh (F5)
  useEffect(() => {
    const draft = readOtpSession();
    if (!draft) return;

    const remainingSeconds = Math.max(
      0,
      Math.ceil((draft.cooldownExpiresAt - Date.now()) / 1000)
    );

    setStep(draft.step);
    setNoHp(draft.noHp);
    setIsRegistered(draft.isRegistered);
    setResendCount(draft.resendCount);
    setCooldownExpiresAt(draft.cooldownExpiresAt);
    setCooldown(remainingSeconds);
    setInfo(draft.info);
    setOtpKey((prev) => prev + 1);
  }, []);

  // Sinkronkan countdown berdasarkan timestamp agar akurat walau tab sempat tidak aktif
  useEffect(() => {
    if (cooldownExpiresAt <= 0) {
      setCooldown(0);
      return;
    }

    const updateRemaining = () => {
      const sisa = Math.max(0, Math.ceil((cooldownExpiresAt - Date.now()) / 1000));
      setCooldown(sisa);
      if (sisa <= 0) {
        setCooldownExpiresAt(0);
      }
    };

    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [cooldownExpiresAt]);

  const persistDraft = useCallback(
    (params: {
      step: Step;
      noHp: string;
      isRegistered: boolean;
      resendCount: number;
      cooldownExpiresAt: number;
      info: string;
    }) => {
      if (params.step === "phone" || !params.noHp) {
        clearOtpSession();
        return;
      }

      saveOtpSession({
        step: params.step,
        noHp: params.noHp,
        isRegistered: params.isRegistered,
        resendCount: params.resendCount,
        cooldownExpiresAt: params.cooldownExpiresAt,
        info: params.info,
        expiresAt: Date.now() + OTP_TTL_MS,
      });
    },
    []
  );

  const redirectToRegister = (phoneValue: string) => {
    clearOtpSession();
    const query = phoneValue
      ? `?phone=${encodeURIComponent(phoneValue)}`
      : "";
    router.push(`/register${query}`);
  };

  const sendOtpForPhone = async (phoneValue: string) => {
    const cleanPhone = phoneValue.trim();
    if (!cleanPhone) {
      setError("Nomor WhatsApp wajib diisi.");
      return;
    }

    setLoading(true);
    setError("");
    setInfo("");

    try {
      const res = await requestOtp({ no_hp: cleanPhone });

      if (res.error) {
        setError(res.error);
        setLoading(false);
        return;
      }

      const registered = res.is_registered ?? false;
      if (!registered) {
        setInfo("Nomor WhatsApp belum terdaftar. Mengalihkan ke halaman daftar...");
        redirectToRegister(cleanPhone);
        return;
      }

      const nextCooldownExpiresAt = Date.now() + RESEND_COOLDOWN * 1000;
      const nextInfo = res.message || "Kode OTP telah dikirim ke WhatsApp Anda.";

      setNoHp(cleanPhone);
      setIsRegistered(true);
      setStep("otp");
      setResendCount(0);
      setOtpKey((prev) => prev + 1);
      setCooldownExpiresAt(nextCooldownExpiresAt);
      setCooldown(RESEND_COOLDOWN);
      setInfo(nextInfo);

      persistDraft({
        step: "otp",
        noHp: cleanPhone,
        isRegistered: true,
        resendCount: 0,
        cooldownExpiresAt: nextCooldownExpiresAt,
        info: nextInfo,
      });
    } catch (err: unknown) {
      setError("Terjadi kesalahan sistem yang tidak diketahui.");
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const phoneValue = (formData.get("no_hp") as string) || "";
    await sendOtpForPhone(phoneValue);
  };

  const handleResendOtp = async () => {
    if (loading || resendLoading || cooldown > 0 || isResendLimitReached) return;

    const cleanPhone = noHp.trim();
    if (!cleanPhone) {
      setError("Nomor WhatsApp tidak ditemukan. Klik Ganti untuk memasukkan ulang.");
      return;
    }

    setResendLoading(true);
    setError("");
    setInfo("");

    try {
      const res = await requestOtp({ no_hp: cleanPhone });

      if (res.error) {
        setError(res.error);
        return;
      }

      const registered = res.is_registered ?? isRegistered;
      if (!registered) {
        setInfo("Nomor WhatsApp belum terdaftar. Mengalihkan ke halaman daftar...");
        redirectToRegister(cleanPhone);
        return;
      }

      const nextCount = resendCount + 1;
      const isLimitNow = nextCount >= MAX_RESEND;
      const nextCooldownExpiresAt = isLimitNow
        ? 0
        : Date.now() + RESEND_COOLDOWN * 1000;
      const nextInfo = isLimitNow
        ? "Kode OTP baru dikirim. Batas kirim ulang (3/3) telah tercapai."
        : res.message ||
          `Kode OTP baru telah dikirim ulang (${nextCount}/${MAX_RESEND}).`;

      setResendCount(nextCount);
      setIsRegistered(true);
      setOtpKey((prev) => prev + 1);
      setCooldownExpiresAt(nextCooldownExpiresAt);
      setCooldown(isLimitNow ? 0 : RESEND_COOLDOWN);
      setInfo(nextInfo);

      persistDraft({
        step: "otp",
        noHp: cleanPhone,
        isRegistered: true,
        resendCount: nextCount,
        cooldownExpiresAt: nextCooldownExpiresAt,
        info: nextInfo,
      });
    } catch (err: unknown) {
      setError("Gagal mengirim ulang kode OTP.");
    } finally {
      setResendLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const formData = new FormData(e.currentTarget);
    const otpValue = ((formData.get("otp") as string) || "").trim();

    if (!/^\d{6}$/.test(otpValue)) {
      setError("Kode OTP harus 6 digit angka.");
      setLoading(false);
      return;
    }

    try {
      const res = await verifyOtp({
        no_hp: noHp,
        otp: otpValue,
      });

      if (res.error) {
        setError(res.error);
        setLoading(false);
        return;
      }

      clearOtpSession();
      window.location.href = "/";
    } catch (err: unknown) {
      setError("Terjadi kesalahan sistem yang tidak diketahui.");
    } finally {
      setLoading(false);
    }
  };

  const handleChangePhone = () => {
    clearOtpSession();
    setStep("phone");
    setResendCount(0);
    setCooldownExpiresAt(0);
    setCooldown(0);
    setOtpKey((prev) => prev + 1);
    setError("");
    setInfo("");
  };

  return (
    <div className="space-y-5">
      {error && (
        <Alert type="error" message={error} onClose={() => setError("")} />
      )}
      {info && !error && (
        <Alert type="success" message={info} onClose={() => setInfo("")} />
      )}

      {step === "phone" ? (
        <form key="step-phone" className="space-y-5" onSubmit={handleSendOtp}>
          <AuthInput
            label="Nomor WhatsApp"
            name="no_hp"
            type="tel"
            defaultValue={noHp}
            placeholder="085785061834"
            icon={<Phone size={18} />}
            required
          />

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary w-full rounded-2xl shadow-xl shadow-primary/30 uppercase font-black tracking-widest mt-4 h-14"
          >
            {loading ? (
              <span className="loading loading-spinner"></span>
            ) : (
              <div className="flex items-center gap-2">
                <span>Kirim Kode OTP</span>
                <ArrowRight size={18} />
              </div>
            )}
          </button>
        </form>
      ) : (
        <form key="step-otp" className="space-y-5" onSubmit={handleVerifyOtp}>
          <AuthInput
            label="Nomor WhatsApp"
            name="no_hp"
            type="tel"
            defaultValue={noHp}
            readOnly
            icon={<Phone size={18} />}
            rightLabel={
              <button
                type="button"
                onClick={handleChangePhone}
                className="text-primary font-black text-[10px] uppercase hover:underline"
              >
                Ganti
              </button>
            }
          />

          <AuthInput
            key={`otp-${otpKey}`}
            label="Kode OTP (6 Digit)"
            name="otp"
            type="text"
            placeholder="123456"
            icon={<KeyRound size={18} />}
            required
          />

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary w-full rounded-2xl shadow-xl shadow-primary/30 uppercase font-black tracking-widest mt-4 h-14"
          >
            {loading ? (
              <span className="loading loading-spinner"></span>
            ) : (
              <div className="flex items-center gap-2">
                <span>Verifikasi & Masuk</span>
                <ArrowRight size={18} />
              </div>
            )}
          </button>

          <div className="flex flex-col items-center gap-1 pt-1">
            <button
              type="button"
              disabled={loading || resendLoading || cooldown > 0 || isResendLimitReached}
              onClick={handleResendOtp}
              className={`btn btn-ghost btn-xs gap-1.5 uppercase font-black text-[11px] tracking-wider disabled:bg-transparent disabled:opacity-100 ${
                isResendLimitReached
                  ? "text-error cursor-not-allowed"
                  : cooldown > 0
                    ? "text-base-content/75 cursor-not-allowed"
                    : "text-primary hover:bg-primary/10"
              }`}
            >
              {resendLoading ? (
                <span className="loading loading-spinner loading-xs text-primary"></span>
              ) : (
                <RotateCcw size={13} />
              )}
              {isResendLimitReached
                ? `Batas Kirim Ulang Tercapai (${MAX_RESEND}/${MAX_RESEND})`
                : cooldown > 0
                  ? `Kirim Ulang (${cooldown}s)`
                  : `Kirim Ulang OTP (${resendCount}/${MAX_RESEND})`}
            </button>

            {isResendLimitReached && (
              <p className="text-[11px] font-medium text-error text-center">
                Anda sudah mencapai batas kirim ulang OTP. Silakan coba lagi beberapa saat lagi.
              </p>
            )}
          </div>
        </form>
      )}
    </div>
  );
}