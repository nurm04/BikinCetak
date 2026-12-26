/* eslint-disable @typescript-eslint/no-unused-vars */
"use client";

import { useState, useEffect, useCallback } from "react";
import {
  UserPlus,
  Mail,
  Lock,
  User,
  Phone,
  KeyRound,
  ArrowRight,
  RotateCcw,
} from "lucide-react";
import AuthInput from "@/components/ui/AuthInput";
import Alert from "@/components/ui/Alert";
import { useRouter } from "next/navigation";
import {
  checkEmail,
  registerUser,
  requestOtp,
  verifyOtp,
  RegisterPayload,
} from "@/services/authService";

type Step = "form" | "otp";

interface RegisterOtpDraft {
  step: Step;
  noHp: string;
  name: string;
  email: string;
  resendCount: number;
  cooldownExpiresAt: number;
  info: string;
  expiresAt: number;
}

const MAX_RESEND = 3;
const RESEND_COOLDOWN = 60;
const OTP_TTL_MS = 5 * 60 * 1000;
const STORAGE_KEY = "bikincetak_wa_register_otp_v1";

function clearRegisterOtpSession(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Abaikan error akses storage
  }
}

function saveRegisterOtpSession(draft: RegisterOtpDraft): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Abaikan error akses storage
  }
}

function readRegisterOtpSession(): RegisterOtpDraft | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<RegisterOtpDraft>;
    if (
      !parsed ||
      (parsed.step !== "form" && parsed.step !== "otp") ||
      typeof parsed.noHp !== "string" ||
      typeof parsed.expiresAt !== "number"
    ) {
      clearRegisterOtpSession();
      return null;
    }

    if (Date.now() >= parsed.expiresAt) {
      clearRegisterOtpSession();
      return null;
    }

    return {
      step: parsed.step,
      noHp: parsed.noHp,
      name: typeof parsed.name === "string" ? parsed.name : "",
      email: typeof parsed.email === "string" ? parsed.email : "",
      resendCount: Number(parsed.resendCount ?? 0),
      cooldownExpiresAt: Number(parsed.cooldownExpiresAt ?? 0),
      info: typeof parsed.info === "string" ? parsed.info : "",
      expiresAt: parsed.expiresAt,
    };
  } catch {
    clearRegisterOtpSession();
    return null;
  }
}

export default function RegisterFormWA() {
  const router = useRouter();

  const [step, setStep] = useState<Step>("form");
  const [draftForm, setDraftForm] = useState({
    name: "",
    email: "",
    number: "",
  });
  const [noHp, setNoHp] = useState<string>("");
  const [formKey, setFormKey] = useState<number>(0);

  const [cooldown, setCooldown] = useState<number>(0);
  const [cooldownExpiresAt, setCooldownExpiresAt] = useState<number>(0);
  const [resendCount, setResendCount] = useState<number>(0);
  const [resendLoading, setResendLoading] = useState<boolean>(false);
  const [otpKey, setOtpKey] = useState<number>(0);

  const [loading, setLoading] = useState<boolean>(false);
  const [alert, setAlert] = useState<{
    msg: string;
    type: "success" | "error";
  } | null>(null);

  const isResendLimitReached = resendCount >= MAX_RESEND;

  const persistDraft = useCallback(
    (params: {
      step: Step;
      noHp: string;
      name: string;
      email: string;
      resendCount: number;
      cooldownExpiresAt: number;
      info: string;
    }) => {
      if (params.step === "form" || !params.noHp) {
        clearRegisterOtpSession();
        return;
      }

      saveRegisterOtpSession({
        step: params.step,
        noHp: params.noHp,
        name: params.name,
        email: params.email,
        resendCount: params.resendCount,
        cooldownExpiresAt: params.cooldownExpiresAt,
        info: params.info,
        expiresAt: Date.now() + OTP_TTL_MS,
      });
    },
    []
  );

  useEffect(() => {
    const draft = readRegisterOtpSession();
    if (!draft) return;

    const remainingSeconds = Math.max(
      0,
      Math.ceil((draft.cooldownExpiresAt - Date.now()) / 1000)
    );

    setStep(draft.step);
    setNoHp(draft.noHp);
    setDraftForm({
      name: draft.name,
      email: draft.email,
      number: draft.noHp,
    });
    setResendCount(draft.resendCount);
    setCooldownExpiresAt(draft.cooldownExpiresAt);
    setCooldown(remainingSeconds);
    setFormKey((prev) => prev + 1);
    setOtpKey((prev) => prev + 1);

    if (draft.info) {
      setAlert({ msg: draft.info, type: "success" });
    }
  }, []);

  useEffect(() => {
    if (cooldownExpiresAt <= 0) {
      setCooldown(0);
      return;
    }

    const updateRemaining = () => {
      const sisa = Math.max(
        0,
        Math.ceil((cooldownExpiresAt - Date.now()) / 1000)
      );
      setCooldown(sisa);
      if (sisa <= 0) {
        setCooldownExpiresAt(0);
      }
    };

    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [cooldownExpiresAt]);

  const handleRegister = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setAlert(null);

    const formData = new FormData(e.currentTarget);
    const payload: RegisterPayload = {
      name: ((formData.get("name") as string) || "").trim(),
      email: ((formData.get("email") as string) || "").trim(),
      number: ((formData.get("number") as string) || "").trim(),
      password: (formData.get("password") as string) || "",
    };

    try {
      // Validasi ketersediaan email di tahap awal sebelum register & kirim OTP
      const emailCheck = await checkEmail(payload.email);
      if (emailCheck.error || emailCheck.available === false) {
        setAlert({
          msg: emailCheck.error || "Email sudah terdaftar.",
          type: "error",
        });
        setLoading(false);
        return;
      }

      const res = await registerUser(payload);

      if (res.error) {
        setAlert({ msg: res.error, type: "error" });
        setLoading(false);
        return;
      }

      const otpRes = await requestOtp({ no_hp: payload.number });
      if (otpRes.error) {
        setAlert({
          msg: `Akun dibuat, namun gagal mengirim OTP: ${otpRes.error}`,
          type: "error",
        });
        setLoading(false);
        return;
      }

      const nextCooldownExpiresAt = Date.now() + RESEND_COOLDOWN * 1000;
      const nextInfo =
        otpRes.message ||
        "Pendaftaran berhasil! Kode OTP telah dikirim ke WhatsApp Anda.";

      setDraftForm({
        name: payload.name,
        email: payload.email,
        number: payload.number,
      });
      setNoHp(payload.number);
      setResendCount(0);
      setOtpKey((prev) => prev + 1);
      setCooldownExpiresAt(nextCooldownExpiresAt);
      setCooldown(RESEND_COOLDOWN);
      setStep("otp");
      setAlert({ msg: nextInfo, type: "success" });

      persistDraft({
        step: "otp",
        noHp: payload.number,
        name: payload.name,
        email: payload.email,
        resendCount: 0,
        cooldownExpiresAt: nextCooldownExpiresAt,
        info: nextInfo,
      });

      setLoading(false);
    } catch (err) {
      setAlert({
        msg: "Terjadi kesalahan sistem yang tidak diketahui.",
        type: "error",
      });
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (loading || resendLoading || cooldown > 0 || isResendLimitReached) return;

    const cleanPhone = noHp.trim();
    if (!cleanPhone) {
      setAlert({
        msg: "Nomor WhatsApp tidak ditemukan. Silakan kembali ke form.",
        type: "error",
      });
      return;
    }

    setResendLoading(true);
    setAlert(null);

    try {
      const res = await requestOtp({ no_hp: cleanPhone });

      if (res.error) {
        setAlert({ msg: res.error, type: "error" });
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
      setOtpKey((prev) => prev + 1);
      setCooldownExpiresAt(nextCooldownExpiresAt);
      setCooldown(isLimitNow ? 0 : RESEND_COOLDOWN);
      setAlert({ msg: nextInfo, type: "success" });

      persistDraft({
        step: "otp",
        noHp: cleanPhone,
        name: draftForm.name,
        email: draftForm.email,
        resendCount: nextCount,
        cooldownExpiresAt: nextCooldownExpiresAt,
        info: nextInfo,
      });
    } catch (err) {
      setAlert({ msg: "Gagal mengirim ulang kode OTP.", type: "error" });
    } finally {
      setResendLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setAlert(null);

    const formData = new FormData(e.currentTarget);
    const otpValue = ((formData.get("otp") as string) || "").trim();

    if (!/^\d{6}$/.test(otpValue)) {
      setAlert({ msg: "Kode OTP harus 6 digit angka.", type: "error" });
      setLoading(false);
      return;
    }

    try {
      // Validasi di tahap OTP hanya no_hp dan otp (tanpa mengirim ulang email)
      const res = await verifyOtp({
        no_hp: noHp,
        otp: otpValue,
      });

      if (res.error) {
        setAlert({ msg: res.error, type: "error" });
        setLoading(false);
        return;
      }

      clearRegisterOtpSession();
      setAlert({
        msg: "Verifikasi OTP berhasil! Mengalihkan...",
        type: "success",
      });
      setTimeout(() => {
        window.location.href = "/";
      }, 1200);
    } catch (err) {
      setAlert({
        msg: "Terjadi kesalahan sistem yang tidak diketahui.",
        type: "error",
      });
      setLoading(false);
    }
  };

  const handleBackToForm = () => {
    clearRegisterOtpSession();
    setStep("form");
    setResendCount(0);
    setCooldownExpiresAt(0);
    setCooldown(0);
    setOtpKey((prev) => prev + 1);
    setAlert(null);
  };

  return (
    <div className="space-y-4">
      {alert && (
        <Alert
          type={alert.type}
          message={alert.msg}
          onClose={() => setAlert(null)}
        />
      )}

      {step === "form" ? (
        <form
          key={`register-step-form-${formKey}`}
          className="space-y-4"
          onSubmit={handleRegister}
        >
          <AuthInput
            label="Nama Lengkap"
            name="name"
            type="text"
            defaultValue={draftForm.name}
            placeholder="Masukkan nama lengkap"
            icon={<User size={18} />}
            required
          />
          <AuthInput
            label="Alamat Email"
            name="email"
            type="email"
            defaultValue={draftForm.email}
            placeholder="email@email.com"
            icon={<Mail size={18} />}
            required
          />
          <AuthInput
            label="WhatsApp"
            name="number"
            type="text"
            defaultValue={draftForm.number}
            placeholder="0812..."
            icon={<Phone size={18} />}
            required
          />
          <AuthInput
            label="Kata Sandi"
            name="password"
            type="password"
            placeholder="••••••••"
            icon={<Lock size={18} />}
            required
          />

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary w-full rounded-2xl shadow-xl shadow-primary/20 uppercase font-black tracking-widest mt-6 h-14"
          >
            {loading ? (
              <span className="loading loading-spinner"></span>
            ) : (
              <div className="flex items-center gap-2">
                <UserPlus size={18} />
                <span>Buat Akun & Kirim OTP</span>
              </div>
            )}
          </button>
        </form>
      ) : (
        <form
          key="register-step-otp"
          className="space-y-4"
          onSubmit={handleVerifyOtp}
        >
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
                onClick={handleBackToForm}
                className="text-primary font-black text-[10px] uppercase hover:underline"
              >
                Ubah Data
              </button>
            }
          />

          <AuthInput
            key={`reg-otp-${otpKey}`}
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
            className="btn btn-primary w-full rounded-2xl shadow-xl shadow-primary/20 uppercase font-black tracking-widest mt-6 h-14"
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
              disabled={
                loading || resendLoading || cooldown > 0 || isResendLimitReached
              }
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
                Anda sudah mencapai batas kirim ulang OTP. Silakan coba lagi
                beberapa saat lagi.
              </p>
            )}
          </div>
        </form>
      )}
    </div>
  );
}