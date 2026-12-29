"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  Camera,
  Check,
  CheckCheck,
  ChevronLeft,
  CornerUpLeft,
  FileText,
  Image as ImageIcon,
  MapPin,
  MessageSquare,
  Package,
  Pencil,
  RefreshCw,
  Send,
  ShoppingBag,
  Star,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import AlertPopup, { type AlertType } from "@/components/ui/AlertPopup";
import {
  getLiveChatPageCached,
  invalidateLiveChatCache,
} from "@/app/actions/liveChatCacheActions";
import {
  deletePesanChat,
  getPesanBintang,
  KirimPesanPayload,
  markRoomAsRead,
  PesanBintangItem,
  PesanChat,
  RekomendasiChat,
  RekomendasiChatItem,
  responRekomendasiChat,
  RoomChatInfo,
  sendPesanChat,
  SumberAmbilLampiran,
  tandaiPesanDibaca,
  terimaRekomendasiJadiPesanan,
  toggleBintangPesan,
  updatePesanChat,
} from "@/services/liveChatService";

interface PopupState {
  isOpen: boolean;
  title: string;
  message: string;
  type: AlertType;
  link?: string;
}

interface LiveChatWorkspaceProps {
  initialRoom: RoomChatInfo | null;
  initialMessages: PesanChat[];
  initialHasMore: boolean;
  initialPage: number;
  initialError: string | null;
  logoUtama?: string;
}

interface SessionChatStore {
  roomKey: string;
  messages: PesanChat[];
  loadedPages: number[];
  maxLoadedPage: number;
  hasMore: boolean;
}

interface NetworkConnectionInfo {
  effectiveType?: string;
  rtt?: number;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

type NetworkQuality = "online" | "slow" | "offline";

type ExtendedPesanChat = PesanChat & {
  deleted_at?: string | null;
  dihapus_pada?: string | null;
  is_deleted?: boolean;
};

interface RealtimePesanBaruPayload {
  id_room?: string;
  pesan?: PesanChat;
}

interface RealtimePesanDibacaPayload {
  id_room?: string;
  waktu_dibaca?: string;
}

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
const PAGE_SIZE = 50;
const EDIT_DELETE_WINDOW_MS = 10 * 60 * 1000;
const ALLOWED_IMAGE_EXTENSIONS = ["jpg", "jpeg", "png", "tif", "tiff", "webp"];
const MAX_UPLOAD_SIZE_BYTES = 200 * 1024 * 1024;
const SESSION_ACTIVE_KEY = "bikincetak_livechat_active_key";

const DEFAULT_NETWORK_STATE: {
  quality: NetworkQuality;
  label: string;
  detail: string;
} = {
  quality: "online",
  label: "Online",
  detail: "Siap",
};

function sessionStorageKey(roomKey: string) {
  return `bikincetak_livechat_store:${roomKey}`;
}

function formatRupiah(val?: number | null) {
  return `Rp ${Number(val ?? 0).toLocaleString("id-ID")}`;
}

function parseJsonObject(val: unknown): Record<string, unknown> {
  if (val && typeof val === "object" && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  if (typeof val === "string" && val.trim() !== "") {
    try {
      const parsed = JSON.parse(val);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function hitungItemSubtotalRekomendasi(item: RekomendasiChatItem): number {
  const qty = Math.max(1, Number(item.jumlah ?? 1));
  let hargaSatuan = Number(item.harga_satuan_snapshot ?? 0);
  const attr = parseJsonObject(item.atribut_custom_snapshot);

  if (attr["Jumlah Halaman"] !== undefined) {
    const hal = Math.max(1, parseInt(String(attr["Jumlah Halaman"]), 10) || 1);
    const nama = String(item.nama_produk_snapshot || "").toLowerCase();
    const sisi =
      nama.includes("2 sisi") || nama.includes("dua sisi") || nama.includes("bolak")
        ? 2
        : 1;
    hargaSatuan += Math.max(0, hal - 1) * sisi * 1500;
  }

  if (attr["Luas Dihargai (m2)"] !== undefined) {
    const luas = Math.max(1, parseFloat(String(attr["Luas Dihargai (m2)"])) || 1);
    hargaSatuan *= luas;
  }

  const totalFinishing = (item.finishing ?? []).reduce((acc, f) => {
    const val = Number(f.harga_finishing_snapshot ?? 0);
    const biaya = f.tipe === "persen" ? hargaSatuan * (val / 100) : val;
    return acc + (f.kali_jumlah_pesan ? biaya * qty : biaya);
  }, 0);

  const sla = Number(item.harga_pengerjaan_snapshot ?? 0);
  return hargaSatuan * qty + totalFinishing + sla;
}

function hitungRingkasanRekomendasi(rek: RekomendasiChat) {
  const items = rek.items ?? [];
  const totalProduk = items.reduce(
    (sum, item) => sum + hitungItemSubtotalRekomendasi(item),
    0
  );
  const totalSla = items.reduce(
    (sum, item) => sum + Number(item.harga_pengerjaan_snapshot ?? 0),
    0
  );
  const ongkir = Number(rek.harga_ongkir ?? 0);
  const diskonVoucher = Number(rek.diskon_voucher_nominal ?? 0);
  const grandTotal = Math.max(0, totalProduk + ongkir - diskonVoucher);

  return { totalProduk, totalSla, ongkir, diskonVoucher, grandTotal };
}

function formatJam(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

function isMessageDeleted(msg: PesanChat): boolean {
  const m = msg as ExtendedPesanChat;
  return Boolean(m.deleted_at || m.dihapus_pada || m.is_deleted);
}

function getDeletedLabel(msg: PesanChat): string {
  return msg.tipe_pengirim === "customer"
    ? "Anda menghapus pesan ini"
    : "Pesan ini dihapus";
}

function getCustomerReceipt(msg: PesanChat): {
  state: "sent" | "delivered" | "read";
  title: string;
} | null {
  if (msg.tipe_pengirim !== "customer") return null;

  if (msg.waktu_dibaca) {
    return { state: "read", title: `Dibaca ${formatJam(msg.waktu_dibaca)}` };
  }

  if (msg.waktu_terkirim || msg.id_pesan_chat) {
    return { state: "delivered", title: "Terkirim (belum dibaca)" };
  }

  return { state: "sent", title: "Belum diterima" };
}

function canCustomerModifyMessage(msg: PesanChat, nowMs: number = Date.now()): boolean {
  if (isMessageDeleted(msg)) return false;
  if (msg.tipe_pengirim !== "customer") return false;
  if (!msg.created_at) return false;
  const createdMs = new Date(msg.created_at).getTime();
  if (Number.isNaN(createdMs)) return false;
  return nowMs - createdMs <= EDIT_DELETE_WINDOW_MS;
}

function isAuthErrorMessage(msg?: string) {
  if (!msg) return false;
  const lower = msg.toLowerCase();
  return lower.includes("login") || lower.includes("sesi") || lower.includes("token");
}

function buildScreenshotFilename(mimeType: string, index: number) {
  const rawExt = mimeType.split("/")[1]?.toLowerCase() || "png";
  const ext = rawExt === "jpeg" ? "jpg" : rawExt;
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `screenshot-${stamp}-${index + 1}.${ext}`;
}

function hasDraggedFiles(dt?: DataTransfer | null) {
  if (!dt) return false;
  return Array.from(dt.types ?? []).includes("Files");
}

function normalizeStarredMessage(row: PesanBintangItem): PesanChat | null {
  const raw = row.pesan as ExtendedPesanChat | undefined;
  const rawId = raw?.id_pesan_chat ?? row.id_pesan_chat ?? row.id;
  if (!raw && rawId === undefined) return null;

  return {
    ...(raw as ExtendedPesanChat),
    id_pesan_chat: String(rawId),
    jenis_pesan: raw?.jenis_pesan || "text",
    tipe_pengirim: raw?.tipe_pengirim || "customer",
    created_at: raw?.created_at ?? "",
    is_starred: true,
    deleted_at: raw?.deleted_at ?? null,
    dihapus_pada: raw?.dihapus_pada ?? null,
    is_deleted: raw ? isMessageDeleted(raw) : false,
  } as PesanChat;
}

function mergeMessagesChrono(existing: PesanChat[], incoming: PesanChat[]): PesanChat[] {
  const map = new Map<string, PesanChat>();
  for (const m of existing) map.set(m.id_pesan_chat, m);
  for (const m of incoming) {
    const prev = map.get(m.id_pesan_chat) as ExtendedPesanChat | undefined;
    const inc = m as ExtendedPesanChat;
    const deleted = isMessageDeleted(inc) || (prev ? isMessageDeleted(prev) : false);
    map.set(m.id_pesan_chat, {
      ...prev,
      ...inc,
      waktu_dibaca: inc.waktu_dibaca ?? prev?.waktu_dibaca ?? null,
      deleted_at:
        inc.deleted_at ?? prev?.deleted_at ?? (deleted ? new Date().toISOString() : null),
      dihapus_pada: inc.dihapus_pada ?? prev?.dihapus_pada ?? null,
      is_deleted: deleted,
    } as PesanChat);
  }
  return Array.from(map.values()).sort((a, b) => {
    const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
    const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
    return ta - tb;
  });
}

function readNetworkSnapshot(): {
  quality: NetworkQuality;
  label: string;
  detail: string;
} {
  if (typeof navigator === "undefined") {
    return DEFAULT_NETWORK_STATE;
  }

  if (!navigator.onLine) {
    return {
      quality: "offline",
      label: "Offline",
      detail: "Tidak ada koneksi internet",
    };
  }

  const navWithConn = navigator as Navigator & {
    connection?: NetworkConnectionInfo;
    mozConnection?: NetworkConnectionInfo;
    webkitConnection?: NetworkConnectionInfo;
  };
  const conn =
    navWithConn.connection || navWithConn.mozConnection || navWithConn.webkitConnection;

  const eff = conn?.effectiveType?.toLowerCase() || "";
  const rtt = typeof conn?.rtt === "number" ? conn.rtt : undefined;
  const isSlow =
    eff === "slow-2g" ||
    eff === "2g" ||
    eff === "3g" ||
    Boolean(conn?.saveData) ||
    (typeof rtt === "number" && rtt >= 800);

  if (isSlow) {
    const parts = [eff ? eff.toUpperCase() : null, rtt ? `${rtt}ms` : null].filter(Boolean);
    return {
      quality: "slow",
      label: "Koneksi Lambat",
      detail: parts.join(" · ") || "Latensi tinggi",
    };
  }

  const parts = [eff ? eff.toUpperCase() : null, rtt ? `${rtt}ms` : null].filter(Boolean);
  return {
    quality: "online",
    label: "Online",
    detail: parts.join(" · ") || "Stabil",
  };
}

export default function LiveChatWorkspace({
  initialRoom,
  initialMessages,
  initialHasMore,
  initialPage,
  initialError,
  logoUtama = "/images/logo-bikincetak.png",
}: LiveChatWorkspaceProps) {
  const router = useRouter();
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messageElementsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const didInitialScrollRef = useRef(false);
  const dragDepthRef = useRef(0);
  const isFetchingOlderRef = useRef(false);
  const isLeavingPageRef = useRef(false);
  const wasOfflineRef = useRef(false);
  const markedReadIdsRef = useRef<Set<string>>(new Set());

  const [roomKey, setRoomKey] = useState<string>("room_default");
  const [room, setRoom] = useState<RoomChatInfo | null>(initialRoom);
  const [messages, setMessages] = useState<PesanChat[]>(initialMessages);
  const [maxLoadedPage, setMaxLoadedPage] = useState<number>(initialPage || 1);
  const [loadedPages, setLoadedPages] = useState<number[]>([initialPage || 1]);
  const [hasMore, setHasMore] = useState<boolean>(initialHasMore);
  const [loadingOlder, setLoadingOlder] = useState<boolean>(false);

  const messagesRef = useRef<PesanChat[]>(initialMessages);
  const metaRef = useRef({
    roomKey: "room_default",
    roomId: initialRoom?.id_room ?? null,
    loadedPages: [initialPage || 1],
    maxLoadedPage: initialPage || 1,
    hasMore: initialHasMore,
  });

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [networkState, setNetworkState] = useState(DEFAULT_NETWORK_STATE);
  const [syncingNetwork, setSyncingNetwork] = useState(false);

  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<"chat" | "bintang">("chat");
  const [starredList, setStarredList] = useState<PesanBintangItem[]>([]);
  const [loadingStarred, setLoadingStarred] = useState(false);

  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<PesanChat | null>(null);
  const [editingMsg, setEditingMsg] = useState<PesanChat | null>(null);
  const [editText, setEditText] = useState("");

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [sumberAmbil, setSumberAmbil] = useState<SumberAmbilLampiran>("upload");
  const [isDragging, setIsDragging] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyRekId, setBusyRekId] = useState<string | null>(null);

  const [chatSectionHeight, setChatSectionHeight] = useState<number | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"environment" | "user">("environment");
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [popup, setPopup] = useState<PopupState>({
    isOpen: false,
    title: "",
    message: "",
    type: "info",
  });

  const isOffline = networkState.quality === "offline";

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    metaRef.current = {
      roomKey,
      roomId: room?.id_room ?? null,
      loadedPages,
      maxLoadedPage,
      hasMore,
    };
  }, [hasMore, loadedPages, maxLoadedPage, room?.id_room, roomKey]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  const saveSessionStore = useCallback(
    (
      key: string,
      nextMessages: PesanChat[],
      nextPages: number[],
      nextMaxPage: number,
      nextHasMore: boolean
    ) => {
      try {
        const store: SessionChatStore = {
          roomKey: key,
          messages: nextMessages,
          loadedPages: nextPages,
          maxLoadedPage: nextMaxPage,
          hasMore: nextHasMore,
        };
        sessionStorage.setItem(sessionStorageKey(key), JSON.stringify(store));
        sessionStorage.setItem(SESSION_ACTIVE_KEY, key);
      } catch {
        // abaikan jika quota penuh
      }
    },
    []
  );

  const syncReadReceiptsForIncoming = useCallback(
    async (list: PesanChat[]) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;

      const unreadStaffMsgs = list.filter(
        (m) =>
          m.tipe_pengirim === "staf" &&
          !m.waktu_dibaca &&
          !markedReadIdsRef.current.has(m.id_pesan_chat)
      );

      if (unreadStaffMsgs.length === 0) return;

      const latest = unreadStaffMsgs[unreadStaffMsgs.length - 1];
      unreadStaffMsgs.forEach((m) => markedReadIdsRef.current.add(m.id_pesan_chat));

      const nowIso = new Date().toISOString();
      const updated = list.map((m) =>
        m.tipe_pengirim === "staf" && !m.waktu_dibaca ? { ...m, waktu_dibaca: nowIso } : m
      );
      messagesRef.current = updated;
      setMessages(updated);

      const meta = metaRef.current;
      saveSessionStore(
        meta.roomKey,
        updated,
        meta.loadedPages,
        meta.maxLoadedPage,
        meta.hasMore
      );

      const res = await tandaiPesanDibaca(latest.id_pesan_chat);
      if (!res.error) {
        void markRoomAsRead();
        void invalidateLiveChatCache(metaRef.current.roomKey);
      }
    },
    [saveSessionStore]
  );

  const applyMergedMessages = useCallback(
    (
      incoming: PesanChat[],
      options?: {
        nextRoomKey?: string;
        nextPages?: number[];
        nextMaxPage?: number;
        nextHasMore?: boolean;
        syncReceipts?: boolean;
      }
    ) => {
      const merged = mergeMessagesChrono(messagesRef.current, incoming);
      messagesRef.current = merged;
      setMessages(merged);

      const meta = metaRef.current;
      const key = options?.nextRoomKey || meta.roomKey;
      const pages = options?.nextPages ?? meta.loadedPages;
      const maxPage = options?.nextMaxPage ?? meta.maxLoadedPage;
      const hasMoreVal = options?.nextHasMore ?? meta.hasMore;

      saveSessionStore(key, merged, pages, maxPage, hasMoreVal);

      if (options?.syncReceipts) {
        window.setTimeout(() => {
          void syncReadReceiptsForIncoming(merged);
        }, 0);
      }
    },
    [saveSessionStore, syncReadReceiptsForIncoming]
  );

  const syncLatestMessages = useCallback(
    async (options?: { forceRefresh?: boolean; includeRoom?: boolean }) => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      setSyncingNetwork(true);
      try {
        const currentKey = metaRef.current.roomKey;
        const fresh = await getLiveChatPageCached({
          page: 1,
          forceRefresh: options?.forceRefresh ?? false,
          roomKeyHint: currentKey !== "room_default" ? currentKey : undefined,
          includeRoom: options?.includeRoom ?? false,
        });
        if (fresh.roomKey) setRoomKey(fresh.roomKey);
        if (fresh.room) {
          setRoom(fresh.room);
          metaRef.current.roomId = fresh.room.id_room ?? null;
        }
        if (!fresh.error && fresh.messages.length > 0) {
          applyMergedMessages(fresh.messages, {
            nextRoomKey: fresh.roomKey || metaRef.current.roomKey,
            syncReceipts: true,
          });
        }
      } finally {
        setSyncingNetwork(false);
      }
    },
    [applyMergedMessages]
  );

  const scrollMessagesToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = messagesContainerRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior });
    });
  }, []);

  // Realtime WebSocket (Laravel Echo + Reverb/Pusher)
  useEffect(() => {
    const appKey = process.env.NEXT_PUBLIC_REVERB_APP_KEY;
    if (typeof window === "undefined") return;

    if (!appKey) {
      console.warn("[LiveChat WS] NEXT_PUBLIC_REVERB_APP_KEY belum di-set, pakai polling.");
      return;
    }

    let cancelled = false;
    let cleanup: (() => void) | undefined;

    const initRealtime = async () => {
      try {
        const [{ default: Echo }, PusherModule] = await Promise.all([
          import("laravel-echo"),
          import("pusher-js"),
        ]);

        if (cancelled) return;

        const PusherCtor =
          (PusherModule as unknown as { default?: typeof PusherModule.default })
            .default ?? PusherModule;
        (window as unknown as { Pusher: unknown }).Pusher = PusherCtor;

        const scheme =
          process.env.NEXT_PUBLIC_REVERB_SCHEME ||
          (window.location.protocol === "https:" ? "https" : "http");
        const wsHost = process.env.NEXT_PUBLIC_REVERB_HOST || window.location.hostname;
        const wsPort = Number(
          process.env.NEXT_PUBLIC_REVERB_PORT || (scheme === "https" ? 443 : 8080)
        );

        const pusherClient = new (PusherCtor as unknown as new (
          key: string,
          opts: Record<string, unknown>
        ) => {
          connection: {
            bind: (event: string, cb: (payload: unknown) => void) => void;
          };
          disconnect: () => void;
        })(appKey, {
          wsHost,
          wsPort,
          wssPort: wsPort,
          forceTLS: scheme === "https",
          enabledTransports: ["ws", "wss"],
          disableStats: true,
          cluster: process.env.NEXT_PUBLIC_PUSHER_APP_CLUSTER || "mt1",
        });

        pusherClient.connection.bind("state_change", (states: unknown) => {
          console.debug("[LiveChat WS] state:", states);
        });

        const echo = new Echo({
          broadcaster: "reverb",
          key: appKey,
          client: pusherClient,
        });

        const channel = echo.channel("live-chat-channel");

        const onPesanBaru = (e: RealtimePesanBaruPayload) => {
          const incoming = e?.pesan;
          const incomingRoom = e?.id_room ?? incoming?.id_room;
          const activeRoomId = metaRef.current.roomId;

          if (!incoming) return;
          if (activeRoomId && incomingRoom && String(incomingRoom) !== String(activeRoomId)) {
            return;
          }

          applyMergedMessages([incoming], { syncReceipts: true });
          scrollMessagesToBottom("smooth");
        };

        const onPesanDibaca = (e: RealtimePesanDibacaPayload) => {
          const incomingRoom = e?.id_room;
          const activeRoomId = metaRef.current.roomId;
          if (activeRoomId && incomingRoom && String(incomingRoom) !== String(activeRoomId)) {
            return;
          }

          const readAt = e?.waktu_dibaca || new Date().toISOString();
          const next = messagesRef.current.map((m) =>
            m.tipe_pengirim === "customer" && !m.waktu_dibaca
              ? { ...m, waktu_dibaca: readAt }
              : m
          );
          messagesRef.current = next;
          setMessages(next);
          const meta = metaRef.current;
          saveSessionStore(
            meta.roomKey,
            next,
            meta.loadedPages,
            meta.maxLoadedPage,
            meta.hasMore
          );
        };

        channel.listen(".pesan.baru", onPesanBaru);
        channel.listen(".pesan.dibaca", onPesanDibaca);

        cleanup = () => {
          channel.stopListening(".pesan.baru", onPesanBaru);
          channel.stopListening(".pesan.dibaca", onPesanDibaca);
          echo.leave("live-chat-channel");
          echo.disconnect();
        };
      } catch (err) {
        console.error("[LiveChat WS] gagal init:", err);
      }
    };

    void initRealtime();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [applyMergedMessages, saveSessionStore, scrollMessagesToBottom]);

  useEffect(() => {
    const navWithConn = navigator as Navigator & {
      connection?: NetworkConnectionInfo;
      mozConnection?: NetworkConnectionInfo;
      webkitConnection?: NetworkConnectionInfo;
    };
    const conn =
      navWithConn.connection || navWithConn.mozConnection || navWithConn.webkitConnection;

    const updateNetwork = () => {
      const snap = readNetworkSnapshot();
      setNetworkState(snap);

      if (snap.quality === "offline") {
        wasOfflineRef.current = true;
      } else if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        void syncLatestMessages({ forceRefresh: true, includeRoom: true });
      }
    };

    const initialTimer = window.setTimeout(updateNetwork, 0);
    window.addEventListener("online", updateNetwork);
    window.addEventListener("offline", updateNetwork);
    conn?.addEventListener?.("change", updateNetwork);

    return () => {
      window.clearTimeout(initialTimer);
      window.removeEventListener("online", updateNetwork);
      window.removeEventListener("offline", updateNetwork);
      conn?.removeEventListener?.("change", updateNetwork);
    };
  }, [syncLatestMessages]);

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      let restoredKey = "";
      let restoredMessages: PesanChat[] = [];
      let restoredHasMore = initialHasMore;

      try {
        const lastKey = sessionStorage.getItem(SESSION_ACTIVE_KEY);
        if (lastKey) {
          const raw = sessionStorage.getItem(sessionStorageKey(lastKey));
          if (raw) {
            const parsed = JSON.parse(raw) as SessionChatStore;
            if (Array.isArray(parsed.messages) && parsed.messages.length > 0) {
              restoredKey = parsed.roomKey;
              restoredMessages = parsed.messages;
              restoredHasMore = Boolean(parsed.hasMore);
              setRoomKey(parsed.roomKey);
              messagesRef.current = parsed.messages;
              setMessages(parsed.messages);
              setLoadedPages(parsed.loadedPages ?? [1]);
              setMaxLoadedPage(parsed.maxLoadedPage ?? 1);
              setHasMore(restoredHasMore);
            }
          }
        }
      } catch {
        // abaikan
      }

      if (typeof navigator !== "undefined" && navigator.onLine) {
        void markRoomAsRead();
      }

      const fresh = await getLiveChatPageCached({
        page: 1,
        forceRefresh: false,
        roomKeyHint: restoredKey || undefined,
        includeRoom: true,
      });

      if (cancelled) return;
      setRoomKey(fresh.roomKey);
      if (fresh.room) {
        setRoom(fresh.room);
        metaRef.current.roomId = fresh.room.id_room ?? null;
      }

      if (!fresh.error) {
        const base = restoredMessages.length > 0 ? restoredMessages : initialMessages;
        const merged = mergeMessagesChrono(base, fresh.messages);
        const meta = metaRef.current;
        const nextPages = Array.from(new Set([...meta.loadedPages, 1])).sort(
          (a, b) => a - b
        );
        const nextMax = Math.max(meta.maxLoadedPage, 1);
        const nextHasMore = restoredMessages.length > 0 ? restoredHasMore : fresh.hasMore;

        messagesRef.current = merged;
        setMessages(merged);
        setLoadedPages(nextPages);
        setMaxLoadedPage(nextMax);
        setHasMore(nextHasMore);

        saveSessionStore(fresh.roomKey, merged, nextPages, nextMax, nextHasMore);

        window.setTimeout(() => {
          void syncReadReceiptsForIncoming(merged);
        }, 0);
      }
    };

    void boot();

    const handlePageHide = () => {
      if (isLeavingPageRef.current) {
        try {
          const active = sessionStorage.getItem(SESSION_ACTIVE_KEY);
          if (active) sessionStorage.removeItem(sessionStorageKey(active));
          sessionStorage.removeItem(SESSION_ACTIVE_KEY);
        } catch {
          // abaikan
        }
      }
    };

    window.addEventListener("pagehide", handlePageHide);
    return () => {
      cancelled = true;
      window.removeEventListener("pagehide", handlePageHide);
      try {
        const active = sessionStorage.getItem(SESSION_ACTIVE_KEY);
        if (active) sessionStorage.removeItem(sessionStorageKey(active));
        sessionStorage.removeItem(SESSION_ACTIVE_KEY);
      } catch {
        // abaikan
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filePreviewUrls = useMemo(() => {
    return selectedFiles.map((file) =>
      file.type.startsWith("image/") ? URL.createObjectURL(file) : null
    );
  }, [selectedFiles]);

  useEffect(() => {
    return () => {
      for (const url of filePreviewUrls) {
        if (url) URL.revokeObjectURL(url);
      }
    };
  }, [filePreviewUrls]);

  useEffect(() => {
    const vv = window.visualViewport;
    const updateHeight = () => {
      if (window.innerWidth >= 1024) {
        setChatSectionHeight(null);
        return;
      }
      const visibleHeight = vv ? vv.height : window.innerHeight;
      const computed = Math.max(320, Math.round(visibleHeight - 92));
      setChatSectionHeight(computed);
    };

    updateHeight();
    window.addEventListener("resize", updateHeight);
    vv?.addEventListener("resize", updateHeight);
    vv?.addEventListener("scroll", updateHeight);

    return () => {
      window.removeEventListener("resize", updateHeight);
      vv?.removeEventListener("resize", updateHeight);
      vv?.removeEventListener("scroll", updateHeight);
    };
  }, []);

  const highlightMessage = useCallback((targetId: string) => {
    setHighlightedId(targetId);
    if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
    highlightTimeoutRef.current = setTimeout(() => {
      setHighlightedId((prev) => (prev === targetId ? null : prev));
    }, 1600);
  }, []);

  const scrollToElementInContainer = useCallback((targetId: string): boolean => {
    const container = messagesContainerRef.current;
    const targetEl = messageElementsRef.current[targetId];
    if (!container || !targetEl) return false;

    const containerRect = container.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    const nextTop = container.scrollTop + (targetRect.top - containerRect.top) - 24;

    container.scrollTo({
      top: Math.max(0, nextTop),
      behavior: "smooth",
    });
    return true;
  }, []);

  const messageMap = useMemo(() => {
    const map = new Map<string, PesanChat>();
    for (const m of messages) map.set(m.id_pesan_chat, m);
    return map;
  }, [messages]);

  const loadOlderPage = useCallback(async () => {
    if (!hasMore || isFetchingOlderRef.current) return false;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setPopup({
        isOpen: true,
        title: "Koneksi Terputus",
        message: "Tidak dapat memuat riwayat chat saat offline.",
        type: "warning",
      });
      return false;
    }

    isFetchingOlderRef.current = true;
    setLoadingOlder(true);

    const container = messagesContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const nextPage = maxLoadedPage + 1;

    const res = await getLiveChatPageCached({
      page: nextPage,
      forceRefresh: false,
      roomKeyHint: roomKey,
      includeRoom: false,
    });

    if (res.error) {
      setLoadingOlder(false);
      isFetchingOlderRef.current = false;
      setPopup({
        isOpen: true,
        title: "Riwayat Chat",
        message: res.error,
        type: "error",
      });
      return false;
    }

    const nextPages = Array.from(new Set([...loadedPages, nextPage])).sort((a, b) => a - b);
    const nextMax = Math.max(maxLoadedPage, nextPage);

    applyMergedMessages(res.messages, {
      nextRoomKey: res.roomKey,
      nextPages,
      nextMaxPage: nextMax,
      nextHasMore: res.hasMore,
    });
    setRoomKey(res.roomKey);
    setLoadedPages(nextPages);
    setMaxLoadedPage(nextMax);
    setHasMore(res.hasMore);

    requestAnimationFrame(() => {
      if (container) {
        const delta = container.scrollHeight - prevScrollHeight;
        container.scrollTop = Math.max(0, delta);
      }
    });

    setLoadingOlder(false);
    isFetchingOlderRef.current = false;
    return true;
  }, [applyMergedMessages, hasMore, loadedPages, maxLoadedPage, roomKey]);

  const handleMessagesScroll = useCallback(() => {
    if (activeTab !== "chat" || !hasMore || isFetchingOlderRef.current) return;
    const el = messagesContainerRef.current;
    if (!el) return;
    if (el.scrollTop <= 80) {
      void loadOlderPage();
    }
  }, [activeTab, hasMore, loadOlderPage]);

  const handleReplyClick = useCallback(
    async (targetId?: string | null, fallbackReply?: PesanChat | null) => {
      const id = targetId || fallbackReply?.id_pesan_chat;
      if (!id) {
        setPopup({
          isOpen: true,
          title: "Pesan Tidak Ditemukan",
          message: "Pesan yang dibalas tidak ditemukan atau sudah dihapus oleh sistem.",
          type: "warning",
        });
        return;
      }

      if (activeTab !== "chat") {
        setActiveTab("chat");
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (scrollToElementInContainer(id)) {
              highlightMessage(id);
            }
          });
        });
      } else if (scrollToElementInContainer(id)) {
        highlightMessage(id);
        return;
      }

      let attempts = 0;
      while (hasMore && attempts < 10) {
        attempts += 1;
        const ok = await loadOlderPage();
        if (!ok) break;
        await new Promise((r) => setTimeout(r, 80));
        if (scrollToElementInContainer(id)) {
          highlightMessage(id);
          return;
        }
      }

      setPopup({
        isOpen: true,
        title: "Pesan Tidak Ditemukan",
        message: "Pesan yang dibalas tidak ditemukan atau sudah dihapus oleh sistem.",
        type: "warning",
      });
    },
    [activeTab, hasMore, highlightMessage, loadOlderPage, scrollToElementInContainer]
  );

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const startCameraStream = useCallback(
    async (facing: "environment" | "user") => {
      stopCameraStream();
      setCameraError(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraOpen(false);
        cameraInputRef.current?.click();
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        setCameraError(
          "Kamera tidak dapat diakses dari browser. Pastikan izin kamera aktif atau gunakan upload file."
        );
      }
    },
    [stopCameraStream]
  );

  const handleOpenCamera = async () => {
    setCameraOpen(true);
    await startCameraStream(cameraFacing);
  };

  const handleSwitchCamera = async () => {
    const nextFacing = cameraFacing === "environment" ? "user" : "environment";
    setCameraFacing(nextFacing);
    await startCameraStream(nextFacing);
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `kamera-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        setSumberAmbil("kamera");
        setSelectedFiles((prev) => [...prev, file].slice(0, 10));
        stopCameraStream();
        setCameraOpen(false);
      },
      "image/jpeg",
      0.9
    );
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
      if (highlightTimeoutRef.current) clearTimeout(highlightTimeoutRef.current);
    };
  }, [stopCameraStream]);

  useEffect(() => {
    if (!initialError) return;
    const timer = setTimeout(() => {
      if (isAuthErrorMessage(initialError)) {
        setPopup({
          isOpen: true,
          title: "Perlu Login",
          message: initialError,
          type: "warning",
          link: "/login",
        });
      } else {
        setPopup({
          isOpen: true,
          title: "Live Chat",
          message: initialError,
          type: "error",
        });
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [initialError]);

  useEffect(() => {
    if (activeTab !== "chat") return;
    if (!didInitialScrollRef.current && messages.length > 0) {
      didInitialScrollRef.current = true;
      scrollMessagesToBottom("auto");
    }
  }, [activeTab, messages.length, scrollMessagesToBottom]);

  useEffect(() => {
    const preventWindowDrop = (e: DragEvent) => {
      if (!hasDraggedFiles(e.dataTransfer)) return;
      e.preventDefault();
    };
    window.addEventListener("dragover", preventWindowDrop);
    window.addEventListener("drop", preventWindowDrop);
    return () => {
      window.removeEventListener("dragover", preventWindowDrop);
      window.removeEventListener("drop", preventWindowDrop);
    };
  }, []);

  useEffect(() => {
    const pollMs = networkState.quality === "slow" ? 25000 : 12000;
    const interval = setInterval(async () => {
      if (document.hidden || sending || !navigator.onLine) return;
      await syncLatestMessages({ forceRefresh: false, includeRoom: false });
    }, pollMs);

    return () => clearInterval(interval);
  }, [networkState.quality, sending, syncLatestMessages]);

  const handleOpenStarredTab = async () => {
    setActiveTab("bintang");
    setLoadingStarred(true);
    const res = await getPesanBintang();
    if (res.success && res.data?.data) {
      setStarredList(res.data.data);
    } else if (res.error) {
      if (isAuthErrorMessage(res.error)) {
        setPopup({
          isOpen: true,
          title: "Perlu Login",
          message: res.error,
          type: "warning",
          link: "/login",
        });
      } else {
        setPopup({
          isOpen: true,
          title: "Pesan Berbintang",
          message: res.error,
          type: "error",
        });
      }
    }
    setLoadingStarred(false);
  };

  const detectJenisPesan = (files: File[]): KirimPesanPayload["jenis_pesan"] => {
    if (files.length === 0) return "text";
    const mime = files[0].type || "";
    if (mime.startsWith("image/")) return "gambar";
    if (mime.startsWith("video/")) return "video";
    return "dokumen";
  };

  const handleFilesSelected = (files: File[], source: SumberAmbilLampiran) => {
    if (files.length === 0) return;

    const validFiles: File[] = [];
    for (const file of files) {
      if (file.size > MAX_UPLOAD_SIZE_BYTES) {
        setPopup({
          isOpen: true,
          title: "File Terlalu Besar!",
          message: `File "${file.name}" melebihi batas maksimal 200MB. Kirim lewat Link Drive atau kompres terlebih dahulu.`,
          type: "warning",
        });
        continue;
      }

      if (source === "kamera" || file.type.startsWith("image/")) {
        const ext = file.name.split(".").pop()?.toLowerCase() || "";
        if (ext && !ALLOWED_IMAGE_EXTENSIONS.includes(ext)) {
          setPopup({
            isOpen: true,
            title: "Format Gambar Tidak Didukung",
            message: "Upload gambar langsung hanya mendukung JPG, JPEG, PNG, WEBP, dan TIF.",
            type: "warning",
          });
          continue;
        }
      }

      validFiles.push(file);
    }

    if (validFiles.length > 0) {
      setSumberAmbil(source);
      setSelectedFiles((prev) => [...prev, ...validFiles].slice(0, 10));
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLFormElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles: File[] = [];

    items.forEach((item, idx) => {
      if (item.kind !== "file" || !item.type.startsWith("image/")) return;
      const blob = item.getAsFile();
      if (!blob) return;
      const filename = buildScreenshotFilename(item.type, idx);
      imageFiles.push(new File([blob], filename, { type: blob.type || item.type }));
    });

    if (imageFiles.length === 0) return;

    e.preventDefault();
    handleFilesSelected(imageFiles, "upload");
  };

  const handleDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);

    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      handleFilesSelected(files, "upload");
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (sending) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setPopup({
        isOpen: true,
        title: "Koneksi Terputus",
        message: "Kamu sedang offline. Periksa jaringan lalu coba kirim lagi.",
        type: "warning",
      });
      return;
    }
    if (!text.trim() && selectedFiles.length === 0) {
      setPopup({
        isOpen: true,
        title: "Pesan Kosong",
        message: "Tulis pesan atau lampirkan file terlebih dahulu.",
        type: "warning",
      });
      return;
    }

    setSending(true);
    const payload: KirimPesanPayload = {
      jenis_pesan: detectJenisPesan(selectedFiles),
      isi_pesan: text.trim() || undefined,
      balas_ke_id_pesan_chat: replyTo?.id_pesan_chat,
      sumber_ambil: sumberAmbil,
      files: selectedFiles.length > 0 ? selectedFiles : undefined,
    };

    const res = await sendPesanChat(payload);
    setSending(false);

    if (res.error || !res.data) {
      if (isAuthErrorMessage(res.error)) {
        setPopup({
          isOpen: true,
          title: "Perlu Login",
          message: res.error || "Silakan login ulang.",
          type: "warning",
          link: "/login",
        });
      } else {
        setPopup({
          isOpen: true,
          title: "Gagal Mengirim",
          message: res.error || "Pesan gagal terkirim.",
          type: "error",
        });
      }
      return;
    }

    void invalidateLiveChatCache(roomKey);
    applyMergedMessages([res.data]);
    setText("");
    setReplyTo(null);
    setSelectedFiles([]);
    setSumberAmbil("upload");
    scrollMessagesToBottom("smooth");
  };

  const handleSendLocation = async () => {
    if (sending) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setPopup({
        isOpen: true,
        title: "Koneksi Terputus",
        message: "Tidak dapat mengirim lokasi saat offline.",
        type: "warning",
      });
      return;
    }
    if (!navigator.geolocation) {
      setPopup({
        isOpen: true,
        title: "Lokasi",
        message: "Perangkat tidak mendukung geolokasi.",
        type: "warning",
      });
      return;
    }

    setSending(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const res = await sendPesanChat({
          jenis_pesan: "lokasi",
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          nama_lokasi: "Lokasi Saya",
          isi_pesan: "Berbagi lokasi pengiriman",
        });
        setSending(false);

        if (res.error || !res.data) {
          setPopup({
            isOpen: true,
            title: "Lokasi",
            message: res.error || "Gagal mengirim lokasi.",
            type: "error",
          });
          return;
        }
        void invalidateLiveChatCache(roomKey);
        applyMergedMessages([res.data]);
        scrollMessagesToBottom("smooth");
      },
      () => {
        setSending(false);
        setPopup({
          isOpen: true,
          title: "Izin Lokasi",
          message: "Izin lokasi ditolak oleh browser.",
          type: "warning",
        });
      }
    );
  };

  const handleSaveEdit = async (msg: PesanChat) => {
    if (!canCustomerModifyMessage(msg, Date.now())) {
      setEditingMsg(null);
      setPopup({
        isOpen: true,
        title: "Batas Waktu Terlewati",
        message: "Pesan yang sudah dikirim lebih dari 10 menit tidak dapat diubah.",
        type: "warning",
      });
      return;
    }

    if (!editText.trim()) {
      setPopup({
        isOpen: true,
        title: "Pesan Kosong",
        message: "Isi pesan tidak boleh kosong.",
        type: "warning",
      });
      return;
    }

    const idPesanChat = msg.id_pesan_chat;
    const res = await updatePesanChat(idPesanChat, editText.trim());
    if (res.error || !res.data) {
      setPopup({
        isOpen: true,
        title: "Edit Pesan",
        message: res.error || "Gagal mengedit pesan.",
        type: "error",
      });
      return;
    }

    void invalidateLiveChatCache(roomKey);
    const next = messagesRef.current.map((m) =>
      m.id_pesan_chat === idPesanChat
        ? { ...m, isi_pesan: res.data!.isi_pesan, waktu_diedit: res.data!.waktu_diedit }
        : m
    );
    messagesRef.current = next;
    setMessages(next);
    saveSessionStore(roomKey, next, loadedPages, maxLoadedPage, hasMore);
    setEditingMsg(null);
    setEditText("");
    setPopup({
      isOpen: true,
      title: "Berhasil",
      message: "Pesan berhasil diperbarui.",
      type: "success",
    });
  };

  const handleDelete = async (msg: PesanChat) => {
    if (!canCustomerModifyMessage(msg, Date.now())) {
      setPopup({
        isOpen: true,
        title: "Batas Waktu Terlewati",
        message: "Pesan yang sudah dikirim lebih dari 10 menit tidak dapat dihapus.",
        type: "warning",
      });
      return;
    }

    const idPesanChat = msg.id_pesan_chat;
    const res = await deletePesanChat(idPesanChat);
    if (res.error) {
      setPopup({
        isOpen: true,
        title: "Hapus Pesan",
        message: res.error,
        type: "error",
      });
      return;
    }

    const deletedAt = new Date().toISOString();
    void invalidateLiveChatCache(roomKey);
    const next = messagesRef.current.map((m) =>
      m.id_pesan_chat === idPesanChat
        ? ({
            ...m,
            isi_pesan: null,
            lampiran: [],
            rekomendasi: null,
            deleted_at: deletedAt,
            dihapus_pada: deletedAt,
            is_deleted: true,
          } as ExtendedPesanChat)
        : m
    );
    messagesRef.current = next;
    setMessages(next);
    saveSessionStore(roomKey, next, loadedPages, maxLoadedPage, hasMore);

    setStarredList((prev) =>
      prev.map((row) => {
        const rowId = row.pesan?.id_pesan_chat || row.id_pesan_chat;
        if (rowId !== idPesanChat || !row.pesan) return row;
        return {
          ...row,
          pesan: {
            ...row.pesan,
            isi_pesan: null,
            lampiran: [],
            rekomendasi: null,
            deleted_at: deletedAt,
            dihapus_pada: deletedAt,
            is_deleted: true,
          } as ExtendedPesanChat,
        };
      })
    );
  };

  const handleToggleStar = async (idPesanChat: string) => {
    const res = await toggleBintangPesan(idPesanChat);
    if (res.error) {
      setPopup({
        isOpen: true,
        title: "Bintang Pesan",
        message: res.error,
        type: "error",
      });
      return;
    }
    const starred = Boolean(res.data?.is_starred);
    const next = messagesRef.current.map((m) =>
      m.id_pesan_chat === idPesanChat ? { ...m, is_starred: starred } : m
    );
    messagesRef.current = next;
    setMessages(next);
    saveSessionStore(roomKey, next, loadedPages, maxLoadedPage, hasMore);
    if (activeTab === "bintang") {
      await handleOpenStarredTab();
    }
  };

  const handleResponRek = async (
    idRekomendasi: string,
    status: "disetujui" | "ditolak"
  ) => {
    setBusyRekId(idRekomendasi);
    const res = await responRekomendasiChat(idRekomendasi, status);
    setBusyRekId(null);

    if (res.error) {
      setPopup({
        isOpen: true,
        title: "Rekomendasi",
        message: res.error,
        type: "error",
      });
      return;
    }

    void invalidateLiveChatCache(roomKey);
    const next: PesanChat[] = messagesRef.current.map((m) =>
      m.rekomendasi?.id_rekomendasi === idRekomendasi
        ? { ...m, rekomendasi: { ...m.rekomendasi, status_respon: status } }
        : m
    );
    messagesRef.current = next;
    setMessages(next);
    saveSessionStore(roomKey, next, loadedPages, maxLoadedPage, hasMore);
    setPopup({
      isOpen: true,
      title: "Rekomendasi",
      message: status === "disetujui" ? "Rekomendasi disetujui." : "Rekomendasi ditolak.",
      type: "success",
    });
  };

  const handleJadikanPesanan = async (idRekomendasi: string) => {
    setBusyRekId(idRekomendasi);
    const res = await terimaRekomendasiJadiPesanan(idRekomendasi);
    setBusyRekId(null);

    if (res.error || !res.data) {
      if (isAuthErrorMessage(res.error)) {
        setPopup({
          isOpen: true,
          title: "Perlu Login",
          message: res.error || "Silakan login ulang.",
          type: "warning",
          link: "/login",
        });
      } else {
        setPopup({
          isOpen: true,
          title: "Buat Pesanan",
          message: res.error || "Gagal membuat pesanan.",
          type: "error",
        });
      }
      return;
    }

    const kode = res.data.kode_transaksi || res.data.id_pesan;
    const idPesanBaru = res.data.id_pesan;
    void invalidateLiveChatCache(roomKey);
    const next: PesanChat[] = messagesRef.current.map((m) => {
      if (m.rekomendasi?.id_rekomendasi !== idRekomendasi) return m;
      const updatedRek: RekomendasiChat = {
        ...m.rekomendasi,
        status_respon: "disetujui",
        id_pesan_terkait: idPesanBaru,
      };
      return { ...m, rekomendasi: updatedRek };
    });
    messagesRef.current = next;
    setMessages(next);
    saveSessionStore(roomKey, next, loadedPages, maxLoadedPage, hasMore);
    setPopup({
      isOpen: true,
      title: "Pesanan Dibuat",
      message: `Pesanan ${kode} berhasil dibuat dari rekomendasi CS.`,
      type: "success",
      link: `/pesanan/${kode}`,
    });
  };

  const renderMessageBubble = (
    msg: PesanChat,
    options?: { attachRef?: boolean; keyPrefix?: string }
  ) => {
    const isCustomer = msg.tipe_pengirim === "customer";
    const deleted = isMessageDeleted(msg);
    const canModify = canCustomerModifyMessage(msg, nowMs);
    const receipt = getCustomerReceipt(msg);
    const replyTargetId = msg.balas_ke_id_pesan_chat ?? msg.balas_ke?.id_pesan_chat;
    const replied =
      (replyTargetId ? messageMap.get(replyTargetId) : null) ?? msg.balas_ke;
    const hasReplyMeta = !deleted && Boolean(replyTargetId || replied);
    const reactKey = options?.keyPrefix
      ? `${options.keyPrefix}-${msg.id_pesan_chat}`
      : msg.id_pesan_chat;

    return (
      <div
        key={reactKey}
        ref={
          options?.attachRef
            ? (el) => {
                messageElementsRef.current[msg.id_pesan_chat] = el;
              }
            : undefined
        }
        className={`group flex flex-col ${isCustomer ? "items-end" : "items-start"}`}
      >
        <div
          className={`relative w-fit max-w-[92%] md:max-w-[74%] px-3.5 py-2 rounded-xl shadow-xs transition-shadow ${
            isCustomer
              ? deleted
                ? "bg-primary/75 text-primary-content/90 rounded-tr-xs"
                : "bg-primary text-primary-content rounded-tr-xs"
              : deleted
              ? "bg-base-100/85 text-base-content/70 border border-base-content/15 rounded-tl-xs"
              : "bg-base-100 text-base-content border border-base-content/10 rounded-tl-xs"
          } ${
            highlightedId === msg.id_pesan_chat
              ? "ring-2 ring-warning ring-offset-2"
              : ""
          }`}
        >
          {deleted ? (
            <div className="space-y-0.5">
              {!isCustomer && msg.pengirim?.name && (
                <p className="text-[11px] font-bold text-primary/80">
                  {msg.pengirim.name}
                </p>
              )}
              <div className="flex items-end justify-end gap-2.5">
                <div className="flex items-center gap-2 text-xs italic opacity-90">
                  <Ban size={14} className="shrink-0 opacity-80" />
                  <span>{getDeletedLabel(msg)}</span>
                </div>
                <span className="text-[10px] opacity-75 whitespace-nowrap shrink-0 leading-none pb-0.5">
                  {formatJam(msg.created_at)}
                </span>
                {receipt && (
                  <span
                    title={receipt.title}
                    className="inline-flex items-center shrink-0 pb-0.5"
                  >
                    {receipt.state === "sent" ? (
                      <Check size={13} className="opacity-80" />
                    ) : receipt.state === "delivered" ? (
                      <CheckCheck size={13} className="opacity-80" />
                    ) : (
                      <CheckCheck size={13} className="text-sky-200" />
                    )}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <>
              {!isCustomer && msg.pengirim?.name && (
                <p className="text-[11px] font-bold text-primary mb-0.5">
                  {msg.pengirim.name}
                </p>
              )}

              {hasReplyMeta && (
                <button
                  type="button"
                  onClick={() => handleReplyClick(replyTargetId, replied)}
                  className={`block w-full text-left px-2.5 py-1.5 mb-1.5 text-xs rounded-md border-l-4 cursor-pointer transition hover:opacity-90 ${
                    isCustomer
                      ? "bg-black/15 border-white/85"
                      : "bg-base-200 border-primary"
                  }`}
                >
                  <p className="line-clamp-2 opacity-90">
                    {replied && isMessageDeleted(replied)
                      ? getDeletedLabel(replied)
                      : replied?.isi_pesan || "Lampiran"}
                  </p>
                </button>
              )}

              {editingMsg?.id_pesan_chat === msg.id_pesan_chat ? (
                <div className="space-y-2 min-w-55">
                  <textarea
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    className="w-full text-xs textarea textarea-bordered text-base-content bg-base-100 rounded-xl"
                    rows={2}
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingMsg(null)}
                      className="btn btn-ghost btn-xs rounded-lg"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(msg)}
                      className="btn btn-neutral btn-xs rounded-lg"
                    >
                      Simpan
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {msg.lampiran && msg.lampiran.length > 0 && (
                    <div className="mb-1.5 space-y-1.5">
                      {msg.lampiran.map((lamp) => {
                        const url = lamp.path_file
                          ? `${API_URL}/storage/${lamp.path_file}`
                          : logoUtama;
                        const isImg = lamp.mime_type?.startsWith("image/");

                        return isImg ? (
                          <a
                            key={lamp.id_lampiran}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="block overflow-hidden rounded-lg bg-black/10"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={url}
                              alt={lamp.nama_file}
                              loading="lazy"
                              className="block max-w-full max-h-80 w-auto h-auto object-contain rounded-lg"
                            />
                          </a>
                        ) : (
                          <a
                            key={lamp.id_lampiran}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className={`flex items-center gap-2 px-3 py-2 text-xs rounded-lg ${
                              isCustomer
                                ? "bg-black/15"
                                : "bg-base-200 border border-base-content/10"
                            }`}
                          >
                            <FileText size={16} className="shrink-0" />
                            <span className="truncate">{lamp.nama_file}</span>
                          </a>
                        );
                      })}
                    </div>
                  )}

                  {msg.jenis_pesan === "lokasi" && msg.latitude && msg.longitude && (
                    <a
                      href={`https://maps.google.com/?q=${msg.latitude},${msg.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 mb-1 text-xs font-bold underline"
                    >
                      <MapPin size={14} />
                      <span>{msg.nama_lokasi || "Buka di Google Maps"}</span>
                    </a>
                  )}

                  {msg.rekomendasi && (
                    <div className="p-3.5 mt-1 mb-2 space-y-3 border bg-base-100 text-base-content rounded-2xl border-base-content/15 w-full min-w-72 max-w-md shadow-xs">
                      <div className="flex items-start justify-between gap-2 pb-2 border-b border-base-content/10">
                        <div>
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-primary">
                            <Package size={13} /> Rekomendasi Produk
                          </span>
                          <p className="font-mono text-[10px] opacity-60">
                            {msg.rekomendasi.id_rekomendasi}
                          </p>
                        </div>
                        <span
                          className={`badge badge-xs font-bold uppercase shrink-0 ${
                            msg.rekomendasi.status_respon === "disetujui"
                              ? "badge-success text-white"
                              : msg.rekomendasi.status_respon === "ditolak"
                              ? "badge-error text-white"
                              : "badge-warning"
                          }`}
                        >
                          {msg.rekomendasi.status_respon}
                        </span>
                      </div>

                      <div className="space-y-2">
                        {(msg.rekomendasi.items ?? []).map((item) => {
                          const attr = parseJsonObject(item.atribut_custom_snapshot);
                          const attrEntries = Object.entries(attr);
                          const subtotalItem = hitungItemSubtotalRekomendasi(item);
                          const adaDiskon = Number(item.total_diskon_snapshot ?? 0) > 0;

                          return (
                            <div
                              key={item.id}
                              className="p-2.5 space-y-1.5 border bg-base-200/50 rounded-xl border-base-content/10"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-xs font-black leading-snug">
                                    {item.nama_produk_snapshot}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                    {adaDiskon && (
                                      <span className="font-mono text-[10px] line-through text-error/75">
                                        {formatRupiah(item.harga_dasar_awal_snapshot)}
                                      </span>
                                    )}
                                    <span className="font-mono text-[11px] font-bold text-primary">
                                      {formatRupiah(item.harga_satuan_snapshot)} / pcs
                                    </span>
                                  </div>
                                </div>
                                <span className="px-2 py-0.5 text-[10px] font-black uppercase rounded-md bg-base-100 border border-base-content/15 shrink-0">
                                  {item.jumlah} PCS
                                </span>
                              </div>

                              {(item.estimasi_pengerjaan_snapshot ||
                                Number(item.harga_pengerjaan_snapshot ?? 0) > 0) && (
                                <div className="flex flex-wrap gap-1">
                                  <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-md bg-warning/20 text-base-content">
                                    {item.estimasi_pengerjaan_snapshot || "Reguler"}
                                    {Number(item.harga_pengerjaan_snapshot ?? 0) > 0 && (
                                      <>
                                        {" "}
                                        (+{" "}
                                        {formatRupiah(item.harga_pengerjaan_snapshot)})
                                      </>
                                    )}
                                  </span>
                                </div>
                              )}

                              {attrEntries.length > 0 && (
                                <div className="space-y-0.5 text-[10px] text-base-content/80">
                                  {attrEntries.map(([k, v]) => (
                                    <div key={k} className="flex justify-between gap-2">
                                      <span className="opacity-70">{k}</span>
                                      <span className="font-bold text-right">
                                        {String(v)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {(item.finishing ?? []).length > 0 && (
                                <div className="space-y-0.5 pt-1 border-t border-base-content/10 text-[10px]">
                                  {item.finishing!.map((f) => (
                                    <div
                                      key={f.id}
                                      className="flex items-center justify-between gap-2 font-semibold uppercase opacity-80"
                                    >
                                      <span className="truncate">
                                        +{f.nama_finishing_snapshot}
                                      </span>
                                      <span className="font-mono shrink-0">
                                        {f.tipe === "persen"
                                          ? `${f.harga_finishing_snapshot}%`
                                          : formatRupiah(f.harga_finishing_snapshot)}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {item.catatan && (
                                <p className="text-[10px] italic opacity-75 border-l-2 border-primary/40 pl-2">
                                  &ldquo;{item.catatan}&rdquo;
                                </p>
                              )}

                              <div className="flex items-end justify-between pt-1.5 border-t border-base-content/10">
                                <span className="text-[9px] uppercase tracking-wider opacity-55">
                                  *Termasuk biaya jasa
                                </span>
                                <span className="font-mono text-xs font-black text-primary">
                                  {formatRupiah(subtotalItem)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="p-2.5 space-y-1 border rounded-xl bg-base-200/30 border-base-content/10 text-[11px]">
                        <div className="flex justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase opacity-60">
                            Pengiriman
                          </span>
                          <span className="font-bold text-right uppercase">
                            {msg.rekomendasi.ekspedisi_nama || "Ambil di Toko"}
                            {msg.rekomendasi.ekspedisi_layanan && (
                              <> - {msg.rekomendasi.ekspedisi_layanan}</>
                            )}
                          </span>
                        </div>
                        {msg.rekomendasi.kode_voucher && (
                          <div className="flex justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase opacity-60">
                              Voucher
                            </span>
                            <span className="font-mono font-bold text-success">
                              {msg.rekomendasi.kode_voucher}
                            </span>
                          </div>
                        )}
                        {msg.rekomendasi.catatan_rekomendasi && (
                          <p className="pt-1 text-[11px] opacity-80 whitespace-pre-line">
                            {msg.rekomendasi.catatan_rekomendasi}
                          </p>
                        )}
                      </div>

                      {(() => {
                        const ringkasan = hitungRingkasanRekomendasi(msg.rekomendasi!);
                        return (
                          <div className="p-2.5 space-y-1 border rounded-xl bg-base-200/40 border-base-content/10 text-[11px]">
                            <div className="flex justify-between">
                              <span className="opacity-70">Total Produk</span>
                              <span className="font-mono font-bold">
                                {formatRupiah(ringkasan.totalProduk)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="opacity-70">Biaya Pengerjaan</span>
                              <span className="font-mono font-bold text-primary">
                                + {formatRupiah(ringkasan.totalSla)}
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="opacity-70">Ongkos Kirim</span>
                              <span className="font-mono font-bold text-primary">
                                + {formatRupiah(ringkasan.ongkir)}
                              </span>
                            </div>
                            {ringkasan.diskonVoucher > 0 && (
                              <div className="flex justify-between">
                                <span className="opacity-70">Diskon Voucher</span>
                                <span className="font-mono font-bold text-error">
                                  - {formatRupiah(ringkasan.diskonVoucher)}
                                </span>
                              </div>
                            )}
                            <div className="flex items-baseline justify-between pt-1.5 mt-1 border-t border-dashed border-base-content/20">
                              <span className="text-[10px] font-black uppercase tracking-wider opacity-70">
                                Total Tagihan
                              </span>
                              <span className="font-mono text-sm font-black text-primary">
                                {formatRupiah(ringkasan.grandTotal)}
                              </span>
                            </div>
                          </div>
                        );
                      })()}

                      <div className="flex flex-wrap gap-2">
                        {msg.rekomendasi.id_pesan_terkait ? (
                          <button
                            type="button"
                            onClick={() =>
                              router.push(`/pesanan/${msg.rekomendasi!.id_pesan_terkait}`)
                            }
                            className="w-full btn btn-success btn-xs rounded-lg text-white font-bold"
                          >
                            <Check size={13} /> Sudah Jadi Pesanan
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={busyRekId === msg.rekomendasi.id_rekomendasi}
                              onClick={() =>
                                handleJadikanPesanan(msg.rekomendasi!.id_rekomendasi)
                              }
                              className="flex-1 btn btn-primary btn-xs rounded-lg font-black uppercase"
                            >
                              <ShoppingBag size={13} />
                              <span>Jadikan Pesanan</span>
                            </button>
                            {msg.rekomendasi.status_respon === "menunggu" && (
                              <button
                                type="button"
                                disabled={busyRekId === msg.rekomendasi.id_rekomendasi}
                                onClick={() =>
                                  handleResponRek(msg.rekomendasi!.id_rekomendasi, "ditolak")
                                }
                                className="btn btn-ghost btn-xs rounded-lg text-error"
                              >
                                Tolak
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex items-end justify-end gap-2">
                    {msg.isi_pesan && (
                      <p className="text-sm leading-snug whitespace-pre-wrap wrap-break-word mr-auto">
                        {msg.isi_pesan}
                      </p>
                    )}
                    <span className="text-[10px] opacity-75 whitespace-nowrap shrink-0 leading-none pb-0.5">
                      {msg.waktu_diedit ? "diedit " : ""}
                      {formatJam(msg.created_at)}
                    </span>
                    {receipt && (
                      <span
                        title={receipt.title}
                        className="inline-flex items-center shrink-0 pb-0.5"
                      >
                        {receipt.state === "sent" ? (
                          <Check size={13} className="opacity-80" />
                        ) : receipt.state === "delivered" ? (
                          <CheckCheck size={13} className="opacity-80" />
                        ) : (
                          <CheckCheck size={13} className="text-sky-200" />
                        )}
                      </span>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {!deleted && (
          <div className="flex items-center gap-0.5 mt-0.5 px-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              type="button"
              onClick={() => {
                setReplyTo(msg);
                setActiveTab("chat");
              }}
              className="btn btn-ghost btn-xs btn-square"
              title="Balas"
            >
              <CornerUpLeft size={12} />
            </button>
            <button
              type="button"
              onClick={() => handleToggleStar(msg.id_pesan_chat)}
              className="btn btn-ghost btn-xs btn-square"
              title="Bintangi"
            >
              <Star
                size={12}
                className={msg.is_starred ? "fill-warning text-warning" : ""}
              />
            </button>
            {isCustomer && canModify && (
              <>
                {msg.jenis_pesan === "text" && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("chat");
                      setEditingMsg(msg);
                      setEditText(msg.isi_pesan || "");
                    }}
                    className="btn btn-ghost btn-xs btn-square"
                    title="Edit (maks 10 menit)"
                  >
                    <Pencil size={12} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(msg)}
                  className="btn btn-ghost btn-xs btn-square text-error"
                  title="Hapus (maks 10 menit)"
                >
                  <Trash2 size={12} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <main className="min-h-dvh px-3 py-4 bg-base-200/80 md:px-8 md:py-6">
      <AlertPopup
        isOpen={popup.isOpen}
        type={popup.type}
        title={popup.title}
        message={popup.message}
        autoClose={popup.type === "success" ? 3000 : undefined}
        onCancel={() => setPopup((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={
          popup.link
            ? () => {
                const target = popup.link!;
                isLeavingPageRef.current = true;
                setPopup((prev) => ({ ...prev, isOpen: false }));
                router.push(target);
              }
            : undefined
        }
      />

      {cameraOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-lg overflow-hidden border shadow-2xl bg-base-100 rounded-2xl border-base-content/15">
            <div className="flex items-center justify-between px-4 py-3 border-b border-base-content/10">
              <span className="text-sm font-black uppercase">Kamera</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  className="btn btn-ghost btn-xs btn-square"
                  title="Ganti kamera"
                >
                  <RefreshCw size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopCameraStream();
                    setCameraOpen(false);
                  }}
                  className="btn btn-ghost btn-xs btn-square"
                  title="Tutup"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="relative flex items-center justify-center bg-black aspect-video">
              {cameraError ? (
                <div className="p-6 text-center text-white space-y-3">
                  <p className="text-xs opacity-90">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      stopCameraStream();
                      setCameraOpen(false);
                      cameraInputRef.current?.click();
                    }}
                    className="btn btn-primary btn-sm rounded-xl"
                  >
                    Buka Pemilih Kamera Perangkat
                  </button>
                </div>
              ) : (
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="object-cover w-full h-full"
                />
              )}
            </div>

            {!cameraError && (
              <div className="flex items-center justify-end gap-2 p-3 border-t border-base-content/10">
                <button
                  type="button"
                  onClick={() => {
                    stopCameraStream();
                    setCameraOpen(false);
                  }}
                  className="btn btn-ghost btn-sm rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleCapturePhoto}
                  className="btn btn-primary btn-sm rounded-xl font-bold gap-1.5"
                >
                  <Camera size={15} />
                  <span>Jepret Foto</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid max-w-7xl grid-cols-1 gap-5 mx-auto lg:grid-cols-4">
        <section
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          style={chatSectionHeight ? { height: `${chatSectionHeight}px` } : undefined}
          className="relative flex flex-col h-[calc(100dvh-6.5rem)] lg:h-[calc(100dvh-6.5rem)] min-h-80 overflow-hidden border shadow-sm lg:col-span-3 bg-base-100 rounded-2xl border-base-content/10"
        >
          {isDragging && (
            <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-primary/15 backdrop-blur-[1px] border-2 border-dashed border-primary rounded-2xl">
              <div className="px-5 py-3 text-xs font-black uppercase tracking-wider bg-base-100 text-primary rounded-xl shadow-md">
                Lepaskan file untuk melampirkan
              </div>
            </div>
          )}

          <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 border-b border-base-content/10 bg-base-100 md:px-5">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  isLeavingPageRef.current = true;
                  router.back();
                }}
                className="btn btn-ghost btn-sm btn-square rounded-xl lg:hidden shrink-0"
                title="Kembali"
              >
                <ChevronLeft size={18} />
              </button>
              <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 text-primary shrink-0">
                <MessageSquare size={19} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="text-sm font-black uppercase tracking-tight truncate">
                    Live Chat BikinCetak
                  </h1>
                  <span
                    className={`badge badge-xs font-bold uppercase shrink-0 ${
                      room?.status_penanganan === "ditangani"
                        ? "badge-success text-white"
                        : "badge-warning"
                    }`}
                  >
                    {room?.status_penanganan === "ditangani" ? "Online" : "Menunggu"}
                  </span>
                </div>
                <p className="text-[11px] opacity-60 truncate">
                  {room?.staf_penangan
                    ? room.staf_penangan.nama
                    : "Kirim pesanmu, tim kami akan segera membalas."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab("chat")}
                className={`btn btn-xs sm:btn-sm rounded-xl font-bold ${
                  activeTab === "chat" ? "btn-primary" : "btn-ghost"
                }`}
              >
                Chat
              </button>
              <button
                type="button"
                onClick={handleOpenStarredTab}
                className={`btn btn-xs sm:btn-sm rounded-xl font-bold gap-1.5 ${
                  activeTab === "bintang" ? "btn-primary" : "btn-ghost"
                }`}
              >
                <Star size={14} />
                <span>Berbintang</span>
              </button>
            </div>
          </header>

          {networkState.quality !== "online" && (
            <div
              className={`flex items-center justify-between gap-3 px-4 py-2 text-xs border-b ${
                isOffline
                  ? "bg-error/15 text-error border-error/25"
                  : "bg-warning/20 text-base-content border-warning/35"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isOffline ? (
                  <WifiOff size={15} className="shrink-0" />
                ) : (
                  <Wifi size={15} className="shrink-0 text-warning" />
                )}
                <span className="font-bold truncate">
                  {networkState.label}: {networkState.detail}
                </span>
              </div>
              {!isOffline && (
                <button
                  type="button"
                  disabled={syncingNetwork}
                  onClick={() => void syncLatestMessages({ forceRefresh: true })}
                  className="btn btn-ghost btn-xs rounded-lg shrink-0 font-bold"
                >
                  {syncingNetwork ? "Sinkron..." : "Coba Lagi"}
                </button>
              )}
            </div>
          )}

          <div
            ref={messagesContainerRef}
            onScroll={handleMessagesScroll}
            className="flex-1 px-3 py-4 space-y-2.5 overflow-y-auto bg-base-200/60 md:px-6"
          >
            {activeTab === "bintang" ? (
              loadingStarred ? (
                <div className="flex justify-center py-12">
                  <span className="loading loading-spinner loading-md text-primary" />
                </div>
              ) : starredList.length === 0 ? (
                <div className="p-10 text-center border bg-base-100 rounded-2xl border-base-content/10">
                  <p className="text-xs font-bold uppercase opacity-50">
                    Belum ada pesan berbintang
                  </p>
                </div>
              ) : (
                starredList
                  .map((row) => ({ row, msg: normalizeStarredMessage(row) }))
                  .filter(
                    (entry): entry is { row: PesanBintangItem; msg: PesanChat } =>
                      Boolean(entry.msg)
                  )
                  .map(({ row, msg }) =>
                    renderMessageBubble(msg, {
                      attachRef: false,
                      keyPrefix: `star-${row.id}`,
                    })
                  )
              )
            ) : (
              <>
                {loadingOlder && (
                  <div className="flex items-center justify-center gap-2 py-2 text-xs font-bold opacity-70">
                    <span className="loading loading-spinner loading-xs text-primary" />
                    <span>Memuat {PAGE_SIZE} pesan sebelumnya...</span>
                  </div>
                )}

                {!loadingOlder && hasMore && (
                  <div className="flex justify-center pb-1">
                    <button
                      type="button"
                      onClick={() => void loadOlderPage()}
                      className="btn btn-ghost btn-xs rounded-full uppercase font-bold"
                    >
                      Scroll ke atas / Muat {PAGE_SIZE} pesan lagi
                    </button>
                  </div>
                )}

                {messages.length === 0 && (
                  <div className="max-w-md p-5 mx-auto my-8 text-center border bg-base-100 rounded-2xl border-base-content/10">
                    <p className="text-xs font-black uppercase tracking-wider text-primary">
                      Mulai Konsultasi Cetak
                    </p>
                    <p className="mt-1.5 text-xs opacity-70">
                      Tanyakan ukuran, bahan, finishing, atau kirimkan desainmu.
                    </p>
                  </div>
                )}

                {messages.map((msg) =>
                  renderMessageBubble(msg, { attachRef: true, keyPrefix: "chat" })
                )}
              </>
            )}
          </div>

          {(replyTo || selectedFiles.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t bg-base-200/70 border-base-content/10">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {replyTo && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 text-xs rounded-xl bg-base-100 border border-base-content/10 truncate max-w-xs">
                    <CornerUpLeft size={12} className="text-primary shrink-0" />
                    <span className="truncate">
                      {isMessageDeleted(replyTo)
                        ? getDeletedLabel(replyTo)
                        : replyTo.isi_pesan || "Lampiran"}
                    </span>
                    <button type="button" onClick={() => setReplyTo(null)}>
                      <X size={12} />
                    </button>
                  </span>
                )}
                {selectedFiles.map((f, idx) => (
                  <span
                    key={`${f.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-xl bg-primary/10 text-primary font-bold"
                  >
                    {filePreviewUrls[idx] && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={filePreviewUrls[idx]!}
                        alt={f.name}
                        className="object-cover w-6 h-6 rounded-md shrink-0"
                      />
                    )}
                    <span className="truncate max-w-40">{f.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={handleSend}
            onPaste={handlePaste}
            className="flex items-center gap-2 p-3 border-t bg-base-100 border-base-content/10 md:px-4"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                handleFilesSelected(files, "upload");
                e.target.value = "";
              }}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                handleFilesSelected(files, "kamera");
                e.target.value = "";
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn btn-ghost btn-sm btn-square rounded-xl shrink-0"
              title="Upload file / desain"
            >
              <ImageIcon size={18} />
            </button>
            <button
              type="button"
              onClick={handleOpenCamera}
              className="btn btn-ghost btn-sm btn-square rounded-xl shrink-0"
              title="Buka kamera"
            >
              <Camera size={18} />
            </button>
            <button
              type="button"
              disabled={isOffline}
              onClick={handleSendLocation}
              className="hidden btn btn-ghost btn-sm btn-square rounded-xl sm:inline-flex shrink-0"
              title="Kirim lokasi"
            >
              <MapPin size={18} />
            </button>

            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onFocus={() => {
                setTimeout(() => scrollMessagesToBottom("smooth"), 180);
              }}
              placeholder={
                isOffline
                  ? "Koneksi offline — tunggu jaringan kembali..."
                  : "Ketik pesan, drag & drop, atau paste screenshot (Ctrl+V)..."
              }
              className="flex-1 input input-bordered input-sm md:input-md rounded-xl bg-base-200/50 focus:outline-primary"
            />

            <button
              type="submit"
              disabled={sending || isOffline || (!text.trim() && selectedFiles.length === 0)}
              className="btn btn-primary btn-sm md:btn-md rounded-xl font-black uppercase px-4 shrink-0"
            >
              {sending ? (
                <span className="loading loading-spinner loading-xs" />
              ) : (
                <>
                  <Send size={16} />
                  <span className="hidden sm:inline">Kirim</span>
                </>
              )}
            </button>
          </form>
        </section>

        <aside className="hidden space-y-4 lg:block">
          <div className="p-5 border shadow-sm card bg-base-100 rounded-2xl border-base-content/10">
            <h2 className="text-[10px] font-black uppercase tracking-widest opacity-40 mb-3">
              Info Konsultasi
            </h2>
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span className="opacity-60">Status</span>
                <span className="font-bold uppercase">{room?.status || "open"}</span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">Penanganan</span>
                <span className="font-bold uppercase text-primary">
                  {room?.status_penanganan || "menunggu"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">CS Aktif</span>
                <span className="font-bold">
                  {room?.staf_penangan?.nama || "Menunggu antrian"}
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-base-content/10">
                <span className="opacity-60">Jaringan</span>
                <span
                  className={`inline-flex items-center gap-1 font-bold uppercase ${
                    isOffline
                      ? "text-error"
                      : networkState.quality === "slow"
                      ? "text-warning"
                      : "text-success"
                  }`}
                >
                  {isOffline ? <WifiOff size={13} /> : <Wifi size={13} />}
                  <span>{networkState.label}</span>
                </span>
              </div>
              <div className="flex justify-between">
                <span className="opacity-60">Detail</span>
                <span className="font-medium opacity-80">{networkState.detail}</span>
              </div>
            </div>
          </div>

          <div className="shadow-xl card bg-primary text-primary-content shadow-primary/20 rounded-2xl">
            <div className="gap-3 p-5 card-body">
              <h3 className="text-xs font-black uppercase underline underline-offset-4">
                Tips Kirim Desain
              </h3>
              <p className="text-xs leading-relaxed opacity-95">
                Untuk preview cepat, kirim <b>JPG/PNG</b>, drag & drop file, atau langsung{" "}
                <b>Ctrl+V</b> screenshot. File mentah besar (PDF, CDR, AI, PSD) bisa kamu
                lampirkan sebagai dokumen atau sertakan link Drive di chat.
              </p>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}