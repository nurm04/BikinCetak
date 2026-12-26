"use server";

import { cookies } from "next/headers";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

export interface RegisterPayload {
  email: string;
  name: string;
  password: string;
  number: string;
}

export interface ResetPasswordPayload {
  token: string;
  email: string;
  password: string;
  password_confirmation: string;
}

export interface AuthResponse {
  message?: string;
  success?: boolean;
  token?: string;
  data?: {
    id: string;
    name: string;
    email: string;
    no_hp?: string;
    token?: string;
  };
  error?: string;
}

export interface CheckEmailResponse {
  success?: boolean;
  available?: boolean;
  message?: string;
  error?: string;
}

export interface RequestOtpPayload {
  no_hp: string;
}

export interface RequestOtpResponse {
  success?: boolean;
  message?: string;
  is_registered?: boolean;
  otp_debug?: string | null;
  error?: string;
}

export interface VerifyOtpPayload {
  no_hp: string;
  otp: string;
  name?: string;
  email?: string;
}

export interface VerifyOtpResponse extends AuthResponse {
  is_new_user?: boolean;
}

interface LaravelErrorBody {
  message?: string;
  errors?: Record<string, string[]>;
}

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function extractLaravelError(
  data: LaravelErrorBody | null,
  fallback: string
): string {
  if (!data) return fallback;

  if (data.errors && typeof data.errors === "object") {
    const firstKey = Object.keys(data.errors)[0];
    const firstMsg = firstKey ? data.errors[firstKey]?.[0] : undefined;
    if (firstMsg) return firstMsg;
  }

  return data.message || fallback;
}

async function persistJwtCookie(
  response: Response,
  data: AuthResponse | null
): Promise<void> {
  let tokenValue = "";
  const setCookies = response.headers.getSetCookie();

  if (setCookies && setCookies.length > 0) {
    const jwtCookieStr = setCookies.find((c) => c.startsWith("jwt="));
    if (jwtCookieStr) {
      tokenValue = jwtCookieStr.split(";")[0].substring(4);
    }
  }

  if (!tokenValue && data?.token) {
    tokenValue = data.token;
  } else if (!tokenValue && data?.data?.token) {
    tokenValue = data.data.token;
  }

  if (tokenValue) {
    const cookieStore = await cookies();
    cookieStore.set({
      name: "jwt",
      value: tokenValue,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24,
    });
  }
}

export async function checkEmail(email: string): Promise<CheckEmailResponse> {
  try {
    const cleanEmail = email.trim().toLowerCase();
    const response = await fetch(`${BASE_URL}/api/auth/check-email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ email: cleanEmail }),
      cache: "no-store",
    });

    const data = await parseJsonSafe<CheckEmailResponse & LaravelErrorBody>(
      response
    );

    if (
      !response.ok ||
      data?.success === false ||
      data?.available === false
    ) {
      return {
        available: false,
        error: extractLaravelError(data, "Email sudah terdaftar."),
      };
    }

    return {
      success: true,
      available: true,
      message: data?.message || "Email tersedia.",
    };
  } catch {
    return { error: "Gagal terhubung ke server." };
  }
}

export async function registerUser(
  payload: RegisterPayload
): Promise<AuthResponse> {
  try {
    const laravelPayload = {
      name: payload.name.trim(),
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
      no_hp: payload.number.trim(),
    };

    const response = await fetch(`${BASE_URL}/api/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(laravelPayload),
      cache: "no-store",
    });

    const data = await parseJsonSafe<AuthResponse & LaravelErrorBody>(response);

    if (!response.ok || data?.success === false || !data) {
      return { error: extractLaravelError(data, "Gagal mendaftar.") };
    }

    return data;
  } catch {
    return { error: "Gagal terhubung ke server percetakan." };
  }
}

export async function loginUser(
  payload: Pick<RegisterPayload, "email" | "password">
): Promise<AuthResponse> {
  try {
    const response = await fetch(`${BASE_URL}/api/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email: payload.email.trim().toLowerCase(),
        password: payload.password,
      }),
      cache: "no-store",
    });

    const data = await parseJsonSafe<AuthResponse & LaravelErrorBody>(response);

    if (!response.ok || data?.success === false || !data) {
      return {
        error: extractLaravelError(data, "Email atau password salah"),
      };
    }

    await persistJwtCookie(response, data);
    return data;
  } catch {
    return { error: "Gagal terhubung ke server." };
  }
}

export async function logoutAction(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete("jwt");
}

export async function sendResetLink(payload: {
  email: string;
}): Promise<{ message?: string; error?: string }> {
  try {
    const response = await fetch(`${BASE_URL}/api/forgot-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ email: payload.email.trim().toLowerCase() }),
      cache: "no-store",
    });

    const data = await parseJsonSafe<LaravelErrorBody>(response);

    if (!response.ok || !data) {
      return {
        error: extractLaravelError(
          data,
          "Gagal mengirim link reset password. Pastikan email terdaftar."
        ),
      };
    }

    return {
      message: data.message || "Tautan reset password berhasil dikirim.",
    };
  } catch {
    return { error: "Gagal terhubung ke server." };
  }
}

export async function resetPassword(
  payload: ResetPasswordPayload
): Promise<{ message?: string; error?: string }> {
  try {
    const response = await fetch(`${BASE_URL}/api/reset-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        ...payload,
        email: payload.email.trim().toLowerCase(),
      }),
      cache: "no-store",
    });

    const data = await parseJsonSafe<LaravelErrorBody>(response);

    if (!response.ok || !data) {
      return {
        error: extractLaravelError(
          data,
          "Gagal mengatur ulang password. Link mungkin kedaluwarsa."
        ),
      };
    }

    return { message: data.message || "Password berhasil diperbarui." };
  } catch {
    return { error: "Gagal terhubung ke server." };
  }
}

export async function requestOtp(
  payload: RequestOtpPayload
): Promise<RequestOtpResponse> {
  try {
    const response = await fetch(`${BASE_URL}/api/auth/otp/request`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ no_hp: payload.no_hp.trim() }),
      cache: "no-store",
    });

    const data = await parseJsonSafe<RequestOtpResponse & LaravelErrorBody>(
      response
    );

    if (!response.ok || data?.success === false || !data) {
      return {
        error: extractLaravelError(
          data,
          "Gagal mengirim kode OTP ke WhatsApp."
        ),
      };
    }

    return data;
  } catch {
    return { error: "Gagal terhubung ke server." };
  }
}

export async function verifyOtp(
  payload: VerifyOtpPayload
): Promise<VerifyOtpResponse> {
  try {
    const response = await fetch(`${BASE_URL}/api/auth/otp/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        ...payload,
        no_hp: payload.no_hp.trim(),
        otp: payload.otp.trim(),
        email: payload.email ? payload.email.trim().toLowerCase() : undefined,
      }),
      cache: "no-store",
    });

    const data = await parseJsonSafe<VerifyOtpResponse & LaravelErrorBody>(
      response
    );

    if (!response.ok || data?.success === false || !data) {
      return {
        error: extractLaravelError(
          data,
          "Kode OTP tidak valid atau sudah kedaluwarsa."
        ),
      };
    }

    await persistJwtCookie(response, data);
    return data;
  } catch {
    return { error: "Gagal terhubung ke server." };
  }
}