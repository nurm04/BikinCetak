// @/services/liveChatService.ts
"use server";

import { cookies } from "next/headers";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

async function getAuthHeader(isMultipart = false): Promise<Record<string, string> | null> {
  const cookieStore = await cookies();
  const jwtCookie = cookieStore.get("jwt");

  if (!jwtCookie) return null;

  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${jwtCookie.value}`,
    Cookie: `jwt=${jwtCookie.value}`,
  };

  if (!isMultipart) {
    headers["Content-Type"] = "application/json";
  }

  return headers;
}

async function parseJsonSafe<T>(response: Response): Promise<LiveChatServiceResponse<T>> {
  try {
    const text = await response.text();
    if (!text) {
      return response.ok ? { success: true } : { success: false, error: `HTTP ${response.status}` };
    }
    const parsed = JSON.parse(text) as LiveChatServiceResponse<T>;
    if (!response.ok) {
      return {
        ...parsed,
        success: false,
        error: parsed.message || parsed.error || `HTTP ${response.status}`,
      };
    }
    if (parsed.success === false && !parsed.error) {
      return {
        ...parsed,
        error: parsed.message || "Permintaan gagal diproses.",
      };
    }
    return parsed;
  } catch {
    return {
      success: false,
      error: response.ok ? "Format respon tidak valid." : `HTTP ${response.status}`,
    };
  }
}

export type JenisPesanChat =
  | "text"
  | "gambar"
  | "video"
  | "dokumen"
  | "lokasi"
  | "rekomendasi_produk"
  | "sistem";

export type TipePengirimChat = "customer" | "staf";
export type SumberAmbilLampiran = "upload" | "kamera";
export type StatusResponRekomendasi = "menunggu" | "disetujui" | "ditolak";

export interface StafPenangan {
  id_staf: string;
  nama: string;
}

export interface LampiranChat {
  id_lampiran: string;
  id_pesan_chat: string;
  disk: string;
  path_file: string;
  path_thumbnail?: string | null;
  nama_file: string;
  mime_type: string;
  ukuran_byte: number;
  lebar_px?: number | null;
  tinggi_px?: number | null;
  durasi_detik?: number | null;
  sumber_ambil: SumberAmbilLampiran;
  created_at?: string;
  updated_at?: string;
}

export interface RekomendasiChatItemFinishing {
  id: number;
  id_rekomendasi_chat_item: number;
  id_sku_finishing: string;
  nama_finishing_snapshot: string;
  harga_finishing_snapshot: number;
  tipe?: "nominal" | "persen" | string;
  kali_jumlah_pesan?: boolean;
}

export interface RekomendasiChatItem {
  id: number;
  id_rekomendasi: string;
  id_sku: string;
  nama_produk_snapshot: string;
  jumlah: number;
  atribut_custom_snapshot?: Record<string, string | number | boolean> | string | null;
  harga_dasar_awal_snapshot?: number;
  total_diskon_snapshot?: number;
  rincian_diskon_snapshot?: Array<{ nama: string; nominal: number }> | string | null;
  harga_satuan_snapshot: number;
  estimasi_pengerjaan_snapshot?: string | null;
  harga_pengerjaan_snapshot?: number;
  total_berat_snapshot?: number;
  file_desain?: { tipe: string; nilai: string } | string | null;
  catatan?: string | null;
  finishing?: RekomendasiChatItemFinishing[];
}

export interface RekomendasiChat {
  id_rekomendasi: string;
  id_pesan_chat: string;
  id_room: string;
  id_staf?: string | null;
  id_alamat?: string | null;
  status_respon: StatusResponRekomendasi;
  id_penawaran_terkait?: string | null;
  id_pesan_terkait?: string | null;
  kode_voucher?: string | null;
  diskon_voucher_nominal?: number;
  ekspedisi_nama?: string | null;
  ekspedisi_layanan?: string | null;
  harga_ongkir?: number;
  catatan_rekomendasi?: string | null;
  items?: RekomendasiChatItem[];
}

export interface PengirimChat {
  id: number;
  name: string;
  role?: string;
}

export interface PesanChat {
  id_pesan_chat: string;
  id_room: string;
  id_pengirim_user: number;
  tipe_pengirim: TipePengirimChat;
  jenis_pesan: JenisPesanChat;
  isi_pesan?: string | null;
  balas_ke_id_pesan_chat?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  nama_lokasi?: string | null;
  alamat_lokasi?: string | null;
  waktu_terkirim?: string | null;
  waktu_dibaca?: string | null;
  waktu_diedit?: string | null;
  created_at?: string;
  updated_at?: string;
  is_starred?: boolean;
  pengirim?: PengirimChat;
  lampiran?: LampiranChat[];
  balas_ke?: PesanChat | null;
  rekomendasi?: RekomendasiChat | null;
}

export interface RoomChatInfo {
  id_room: string;
  status: "open" | "pending" | "closed";
  status_penanganan: "menunggu" | "ditangani";
  staf_penangan?: StafPenangan | null;
  belum_dibaca_customer: number;
  waktu_pesan_terakhir?: string | null;
  pesan_terakhir?: PesanChat | null;
}

export interface PaginatedPesanChat {
  current_page: number;
  data: PesanChat[];
  last_page: number;
  per_page: number;
  total: number;
  next_page_url?: string | null;
  prev_page_url?: string | null;
}

export interface PesanBintangItem {
  id: number;
  user_id: number;
  id_pesan_chat: string;
  dibintangi_pada: string;
  pesan?: PesanChat;
}

export interface LiveChatServiceResponse<T = unknown> {
  success?: boolean;
  message?: string;
  data?: T;
  error?: string;
}

export interface KirimPesanPayload {
  jenis_pesan: "text" | "gambar" | "video" | "dokumen" | "lokasi";
  isi_pesan?: string;
  balas_ke_id_pesan_chat?: string;
  latitude?: number;
  longitude?: number;
  nama_lokasi?: string;
  alamat_lokasi?: string;
  sumber_ambil?: SumberAmbilLampiran;
  files?: File[];
}

export interface TerimaRekomendasiResult {
  id_pesan: string;
  kode_transaksi?: string | null;
  total_tagihan?: number;
}

export async function getRoomChat(): Promise<LiveChatServiceResponse<RoomChatInfo>> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const response = await fetch(`${API_URL}/api/live-chat/room`, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    return await parseJsonSafe<RoomChatInfo>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat mengambil room live chat." };
  }
}

export async function markRoomAsRead(): Promise<LiveChatServiceResponse<null>> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const response = await fetch(`${API_URL}/api/live-chat/room/baca-semua`, {
      method: "POST",
      headers,
      cache: "no-store",
    });

    return await parseJsonSafe<null>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat menandai pesan dibaca." };
  }
}

export async function getPesanChat(
  page = 1,
  perPage = 30
): Promise<LiveChatServiceResponse<PaginatedPesanChat>> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const params = new URLSearchParams({
      page: String(page),
      per_page: String(perPage),
    });

    const response = await fetch(`${API_URL}/api/live-chat/pesan?${params.toString()}`, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    return await parseJsonSafe<PaginatedPesanChat>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat mengambil riwayat chat." };
  }
}

export async function sendPesanChat(
  payload: KirimPesanPayload
): Promise<LiveChatServiceResponse<PesanChat>> {
  try {
    const hasFiles = Array.isArray(payload.files) && payload.files.length > 0;
    const headers = await getAuthHeader(hasFiles);

    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    let body: BodyInit;

    if (hasFiles) {
      const formData = new FormData();
      formData.append("jenis_pesan", payload.jenis_pesan);
      if (payload.isi_pesan) formData.append("isi_pesan", payload.isi_pesan);
      if (payload.balas_ke_id_pesan_chat) {
        formData.append("balas_ke_id_pesan_chat", payload.balas_ke_id_pesan_chat);
      }
      if (payload.latitude !== undefined) formData.append("latitude", String(payload.latitude));
      if (payload.longitude !== undefined) formData.append("longitude", String(payload.longitude));
      if (payload.nama_lokasi) formData.append("nama_lokasi", payload.nama_lokasi);
      if (payload.alamat_lokasi) formData.append("alamat_lokasi", payload.alamat_lokasi);
      if (payload.sumber_ambil) formData.append("sumber_ambil", payload.sumber_ambil);

      for (const file of payload.files!) {
        formData.append("files[]", file);
      }

      body = formData;
    } else {
      body = JSON.stringify({
        jenis_pesan: payload.jenis_pesan,
        isi_pesan: payload.isi_pesan ?? null,
        balas_ke_id_pesan_chat: payload.balas_ke_id_pesan_chat ?? null,
        latitude: payload.latitude ?? null,
        longitude: payload.longitude ?? null,
        nama_lokasi: payload.nama_lokasi ?? null,
        alamat_lokasi: payload.alamat_lokasi ?? null,
        sumber_ambil: payload.sumber_ambil ?? "upload",
      });
    }

    const response = await fetch(`${API_URL}/api/live-chat/pesan`, {
      method: "POST",
      headers,
      body,
      cache: "no-store",
    });

    return await parseJsonSafe<PesanChat>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat mengirim pesan." };
  }
}

export async function updatePesanChat(
  id_pesan_chat: string,
  isi_pesan: string
): Promise<LiveChatServiceResponse<PesanChat>> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const response = await fetch(
      `${API_URL}/api/live-chat/pesan/${encodeURIComponent(id_pesan_chat)}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ isi_pesan }),
      }
    );

    return await parseJsonSafe<PesanChat>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat mengedit pesan." };
  }
}

export async function deletePesanChat(
  id_pesan_chat: string
): Promise<LiveChatServiceResponse<null>> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const response = await fetch(
      `${API_URL}/api/live-chat/pesan/${encodeURIComponent(id_pesan_chat)}`,
      {
        method: "DELETE",
        headers,
      }
    );

    return await parseJsonSafe<null>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat menghapus pesan." };
  }
}

export async function toggleBintangPesan(
  id_pesan_chat: string
): Promise<LiveChatServiceResponse<{ is_starred: boolean }>> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const response = await fetch(
      `${API_URL}/api/live-chat/pesan/${encodeURIComponent(id_pesan_chat)}/bintang`,
      {
        method: "POST",
        headers,
      }
    );

    return await parseJsonSafe<{ is_starred: boolean }>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat mengubah status bintang." };
  }
}

export async function getPesanBintang(): Promise<
  LiveChatServiceResponse<{ data: PesanBintangItem[] }>
> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const response = await fetch(`${API_URL}/api/live-chat/pesan-bintang`, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    return await parseJsonSafe<{ data: PesanBintangItem[] }>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat mengambil pesan berbintang." };
  }
}

export async function tandaiPesanDibaca(
  id_pesan_chat: string
): Promise<LiveChatServiceResponse<null>> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const response = await fetch(
      `${API_URL}/api/live-chat/pesan/${encodeURIComponent(id_pesan_chat)}/baca`,
      {
        method: "PATCH",
        headers,
      }
    );

    return await parseJsonSafe<null>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat menandai pesan dibaca." };
  }
}

export async function getRekomendasiChat(
  id_rekomendasi: string
): Promise<LiveChatServiceResponse<RekomendasiChat>> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const response = await fetch(
      `${API_URL}/api/live-chat/rekomendasi/${encodeURIComponent(id_rekomendasi)}`,
      {
        method: "GET",
        headers,
        cache: "no-store",
      }
    );

    return await parseJsonSafe<RekomendasiChat>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat mengambil detail rekomendasi." };
  }
}

export async function responRekomendasiChat(
  id_rekomendasi: string,
  status_respon: "disetujui" | "ditolak"
): Promise<LiveChatServiceResponse<RekomendasiChat>> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const response = await fetch(
      `${API_URL}/api/live-chat/rekomendasi/${encodeURIComponent(id_rekomendasi)}/respon`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status_respon }),
      }
    );

    return await parseJsonSafe<RekomendasiChat>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat mengirim respon rekomendasi." };
  }
}

export async function terimaRekomendasiJadiPesanan(
  id_rekomendasi: string,
  id_alamat?: string
): Promise<LiveChatServiceResponse<TerimaRekomendasiResult>> {
  try {
    const headers = await getAuthHeader();
    if (!headers) {
      return { success: false, error: "Silakan login terlebih dahulu." };
    }

    const response = await fetch(
      `${API_URL}/api/live-chat/rekomendasi/${encodeURIComponent(id_rekomendasi)}/pesan`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ id_alamat: id_alamat ?? null }),
      }
    );

    return await parseJsonSafe<TerimaRekomendasiResult>(response);
  } catch {
    return { success: false, error: "Terjadi kesalahan saat membuat pesanan dari rekomendasi." };
  }
}