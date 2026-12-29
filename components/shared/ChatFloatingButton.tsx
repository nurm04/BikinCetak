"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageCircle, X, Phone, Mail, Bell } from "lucide-react";
import {
  getLiveChatPageCached,
  invalidateLiveChatCache,
} from "@/app/actions/liveChatCacheActions";
import type { PesanChat } from "@/services/liveChatService";

interface RealtimePesanBaruPayload {
  id_room?: string;
  pesan?: PesanChat;
}

interface RealtimePesanDibacaPayload {
  id_room?: string;
}

interface PopupToastItem {
  uid: string;
  messageId?: string;
  sender: string;
  text: string;
  time: string;
}

const UNREAD_IDS_PREFIX = "bikincetak_livechat_unread_ids:";
const PROCESSED_EVENTS_PREFIX = "bikincetak_livechat_ws_events:";

function readUnreadIds(roomKey: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = sessionStorage.getItem(`${UNREAD_IDS_PREFIX}${roomKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.length > 0)
      : [];
  } catch {
    return [];
  }
}

function writeUnreadIds(roomKey: string, ids: string[]) {
  if (typeof window === "undefined") return;
  try {
    const unique = Array.from(new Set(ids)).slice(-200);
    sessionStorage.setItem(`${UNREAD_IDS_PREFIX}${roomKey}`, JSON.stringify(unique));
  } catch {
    // abaikan
  }
}

function hasProcessedWsEvent(roomKey: string, eventKey: string): boolean {
  if (typeof window === "undefined" || !eventKey) return false;
  try {
    const raw = sessionStorage.getItem(`${PROCESSED_EVENTS_PREFIX}${roomKey}`);
    if (!raw) return false;
    const list = JSON.parse(raw) as string[];
    return Array.isArray(list) && list.includes(eventKey);
  } catch {
    return false;
  }
}

function markProcessedWsEvent(roomKey: string, eventKey: string) {
  if (typeof window === "undefined" || !eventKey) return;
  try {
    const key = `${PROCESSED_EVENTS_PREFIX}${roomKey}`;
    const raw = sessionStorage.getItem(key);
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    if (!list.includes(eventKey)) {
      sessionStorage.setItem(key, JSON.stringify([...list, eventKey].slice(-200)));
    }
  } catch {
    // abaikan
  }
}

function formatMessagePreview(msg: PesanChat): string {
  if (msg.isi_pesan && msg.isi_pesan.trim()) return msg.isi_pesan.trim();
  if (msg.rekomendasi) return "Mengirim rekomendasi produk";
  if (msg.jenis_pesan === "lokasi") return "Berbagi lokasi";
  if (msg.lampiran && msg.lampiran.length > 0) {
    return `Mengirim ${msg.lampiran.length} lampiran`;
  }
  return "Mengirim pesan baru";
}

function playNotificationBeep() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.19);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 260);
  } catch {
    // abaikan jika autoplay diblokir
  }
}

export default function ChatFloatingButton() {
  const pathname = usePathname();
  const isOnLiveChat = pathname?.startsWith("/live-chat") ?? false;

  const [isOpen, setIsOpen] = useState(false);
  const [roomKey, setRoomKey] = useState("room_default");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [unreadIds, setUnreadIds] = useState<string[]>([]);
  const [toastQueue, setToastQueue] = useState<PopupToastItem[]>([]);
  const [activeToast, setActiveToast] = useState<PopupToastItem | null>(null);
  const [latestPreview, setLatestPreview] = useState<{
    sender: string;
    text: string;
    time: string;
  } | null>(null);

  const roomKeyRef = useRef(roomKey);
  const roomIdRef = useRef(roomId);
  const isOnLiveChatRef = useRef(isOnLiveChat);
  const isOpenRef = useRef(isOpen);
  const toastTimerRef = useRef<number | null>(null);

  const unreadCount = isOnLiveChat ? 0 : unreadIds.length;

  useEffect(() => {
    roomKeyRef.current = roomKey;
  }, [roomKey]);

  useEffect(() => {
    roomIdRef.current = roomId;
  }, [roomId]);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      setActiveToast(null);
      setToastQueue([]);
    }
  }, [isOpen]);

  const clearUnreadState = useCallback((key: string) => {
    setUnreadIds([]);
    writeUnreadIds(key, []);
  }, []);

  useEffect(() => {
    isOnLiveChatRef.current = isOnLiveChat;
    if (isOnLiveChat) {
      clearUnreadState(roomKeyRef.current);
      setActiveToast(null);
      setToastQueue([]);
    }
  }, [isOnLiveChat, clearUnreadState]);

  const enqueuePopup = useCallback((item: Omit<PopupToastItem, "uid">) => {
    if (isOnLiveChatRef.current || isOpenRef.current) return;

    const popupItem: PopupToastItem = {
      ...item,
      uid: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };

    setLatestPreview({
      sender: popupItem.sender,
      text: popupItem.text,
      time: popupItem.time,
    });

    setToastQueue((prev) => [...prev.slice(-9), popupItem]);
  }, []);

  // Tampilkan popup satu per satu dari antrean agar tiap pesan masuk terlihat
  useEffect(() => {
    if (activeToast || toastQueue.length === 0 || isOpen || isOnLiveChat) return;

    const [next, ...rest] = toastQueue;
    setActiveToast(next);
    setToastQueue(rest);
  }, [activeToast, toastQueue, isOpen, isOnLiveChat]);

  useEffect(() => {
    if (!activeToast) return;
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setActiveToast(null);
    }, 4500);

    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [activeToast]);

  const triggerBrowserNotification = useCallback((title: string, body: string) => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    if (!document.hidden && isOnLiveChatRef.current) return;

    try {
      const n = new Notification(title, {
        body,
        icon: "/images/logo-bikincetak.png",
        tag: `bikincetak-livechat-${Date.now()}`,
      });
      n.onclick = () => {
        window.focus();
        window.location.href = "/live-chat";
      };
    } catch {
      // abaikan
    }
  }, []);

  const syncUnreadFromServer = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    try {
      const res = await getLiveChatPageCached({
        page: 1,
        forceRefresh: true,
        includeRoom: true,
      });

      if (res.error) return;

      const resolvedKey = res.roomKey || roomKeyRef.current;
      setRoomKey(resolvedKey);
      roomKeyRef.current = resolvedKey;

      if (res.room?.id_room) {
        setRoomId(res.room.id_room);
        roomIdRef.current = res.room.id_room;
      }

      if (isOnLiveChatRef.current) {
        clearUnreadState(resolvedKey);
        return;
      }

      const serverUnreadIds = res.messages
        .filter((m) => m.tipe_pengirim === "staf" && !m.waktu_dibaca)
        .map((m) => m.id_pesan_chat)
        .filter(Boolean);

      setUnreadIds(serverUnreadIds);
      writeUnreadIds(resolvedKey, serverUnreadIds);

      const previousIds = new Set(readUnreadIds(resolvedKey));
      const newlyArrived = res.messages.filter(
        (m) =>
          m.tipe_pengirim === "staf" &&
          !m.waktu_dibaca &&
          m.id_pesan_chat &&
          !previousIds.has(m.id_pesan_chat)
      );

      for (const msg of newlyArrived) {
        const sender = msg.pengirim?.name || "CS BikinCetak";
        const body = formatMessagePreview(msg);
        const time = msg.created_at
          ? new Date(msg.created_at).toLocaleTimeString("id-ID", {
              hour: "2-digit",
              minute: "2-digit",
            })
          : new Date().toLocaleTimeString("id-ID", {
              hour: "2-digit",
              minute: "2-digit",
            });

        enqueuePopup({
          messageId: msg.id_pesan_chat,
          sender,
          text: body,
          time,
        });
      }

      if (newlyArrived.length > 0) {
        playNotificationBeep();
        const last = newlyArrived[newlyArrived.length - 1];
        triggerBrowserNotification(
          `Pesan baru dari ${last.pengirim?.name || "CS BikinCetak"}`,
          formatMessagePreview(last)
        );
      }
    } catch {
      // abaikan jika guest / belum login
    }
  }, [clearUnreadState, enqueuePopup, triggerBrowserNotification]);

  // Escape untuk menutup drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    if (isOpen) {
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  // Boot unread awal + polling + visibilitychange
  useEffect(() => {
    const initialIds = readUnreadIds(roomKeyRef.current);
    if (initialIds.length > 0 && !isOnLiveChatRef.current) {
      setUnreadIds(initialIds);
    }

    void syncUnreadFromServer();

    const interval = window.setInterval(() => {
      if (document.hidden || isOnLiveChatRef.current) return;
      void syncUnreadFromServer();
    }, 12000);

    const onVisibility = () => {
      if (!document.hidden && !isOnLiveChatRef.current) {
        void syncUnreadFromServer();
      }
    };

    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(interval);
    };
  }, [syncUnreadFromServer]);

  // Realtime WebSocket (Laravel Echo + Reverb/Pusher)
  useEffect(() => {
    const appKey = process.env.NEXT_PUBLIC_REVERB_APP_KEY;
    if (typeof window === "undefined" || !appKey) return;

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
        const wsHost =
          process.env.NEXT_PUBLIC_REVERB_HOST || window.location.hostname;
        const wsPort = Number(
          process.env.NEXT_PUBLIC_REVERB_PORT ||
            (scheme === "https" ? 443 : 8080)
        );

        const pusherClient = new (PusherCtor as unknown as new (
          key: string,
          opts: Record<string, unknown>
        ) => {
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

        const echo = new Echo({
          broadcaster: "reverb",
          key: appKey,
          client: pusherClient,
        });

        const channel = echo.channel("live-chat-channel");

        const onPesanBaru = (e: RealtimePesanBaruPayload) => {
          const incoming = e?.pesan;
          if (!incoming) return;

          const incomingRoom = e?.id_room ?? incoming.id_room;
          const activeRoomId = roomIdRef.current;
          if (
            activeRoomId &&
            incomingRoom &&
            String(incomingRoom) !== String(activeRoomId)
          ) {
            return;
          }

          void invalidateLiveChatCache(roomKeyRef.current);

          if (incoming.tipe_pengirim !== "staf") return;
          if (isOnLiveChatRef.current) return;

          const key = roomKeyRef.current;
          const msgId = incoming.id_pesan_chat || "";
          const eventDedupeKey = msgId
            ? `${msgId}:${incoming.created_at || ""}`
            : `anon:${Date.now()}`;

          if (hasProcessedWsEvent(key, eventDedupeKey)) {
            return;
          }
          markProcessedWsEvent(key, eventDedupeKey);

          setUnreadIds((prev) => {
            const next = msgId
              ? Array.from(new Set([...prev, msgId]))
              : [...prev, eventDedupeKey];
            writeUnreadIds(key, next);
            return next;
          });

          const sender = incoming.pengirim?.name || "CS BikinCetak";
          const body = formatMessagePreview(incoming);
          const time = incoming.created_at
            ? new Date(incoming.created_at).toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
              })
            : new Date().toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
              });

          enqueuePopup({ messageId: msgId, sender, text: body, time });
          playNotificationBeep();
          triggerBrowserNotification(`Pesan baru dari ${sender}`, body);
        };

        const onPesanDibaca = (e: RealtimePesanDibacaPayload) => {
          const incomingRoom = e?.id_room;
          const activeRoomId = roomIdRef.current;
          if (
            activeRoomId &&
            incomingRoom &&
            String(incomingRoom) !== String(activeRoomId)
          ) {
            return;
          }

          clearUnreadState(roomKeyRef.current);
          setActiveToast(null);
          setToastQueue([]);
        };

        channel.listen(".pesan.baru", onPesanBaru);
        channel.listen(".pesan.dibaca", onPesanDibaca);

        cleanup = () => {
          channel.stopListening(".pesan.baru", onPesanBaru);
          channel.stopListening(".pesan.dibaca", onPesanDibaca);
          echo.leave("live-chat-channel");
          echo.disconnect();
        };
      } catch {
        // fallback ke polling
      }
    };

    void initRealtime();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [clearUnreadState, enqueuePopup, triggerBrowserNotification]);

  const handleOpenDrawer = () => {
    setIsOpen(true);
    setActiveToast(null);
    setToastQueue([]);
    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      void Notification.requestPermission().catch(() => {});
    }
  };

  const handleOpenLiveChat = () => {
    setIsOpen(false);
    setActiveToast(null);
    setToastQueue([]);
    clearUnreadState(roomKeyRef.current);
  };

  const handleDismissToast = () => {
    setActiveToast(null);
  };

  return (
    <>
      {/* Popup Notifikasi Realtime Setiap Pesan Masuk */}
      {activeToast && !isOpen && !isOnLiveChat && (
        <div className="fixed bottom-36 md:bottom-24 right-3 z-[60] w-[calc(100vw-1.5rem)] max-w-80 rounded-2xl border border-base-300 bg-base-100 text-base-content shadow-2xl p-3.5 transition-all">
          <div className="flex items-start justify-between gap-2">
            <Link
              href="/live-chat"
              onClick={handleOpenLiveChat}
              className="flex items-start gap-2.5 min-w-0 flex-1"
            >
              <div className="w-8 h-8 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0 mt-0.5">
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold truncate">
                    {activeToast.sender}
                  </span>
                  <span className="text-[10px] opacity-60 shrink-0">
                    {activeToast.time}
                  </span>
                  {toastQueue.length > 0 && (
                    <span className="badge badge-primary badge-xs font-bold shrink-0">
                      +{toastQueue.length}
                    </span>
                  )}
                </div>
                <p className="text-xs opacity-80 line-clamp-2 mt-0.5">
                  {activeToast.text}
                </p>
              </div>
            </Link>
            <button
              type="button"
              onClick={handleDismissToast}
              aria-label="Tutup notifikasi"
              className="btn btn-ghost btn-xs btn-square shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Tombol Chat Mepet Kanan, Rounded di Sisi Kiri */}
      <button
        type="button"
        onClick={handleOpenDrawer}
        aria-label={
          unreadCount > 0
            ? `Hubungi Kami (${unreadCount} pesan belum dibaca)`
            : "Hubungi Kami"
        }
        title={
          unreadCount > 0
            ? `Hubungi Kami • ${unreadCount} pesan baru`
            : "Hubungi Kami"
        }
        className="fixed bottom-20 md:bottom-6 right-0 z-40 inline-flex items-center justify-center bg-primary text-primary-content pl-3.5 pr-3 py-3 rounded-l-full rounded-r-none shadow-lg hover:brightness-105 active:scale-95 transition-all cursor-pointer"
      >
        <span className="relative inline-flex items-center justify-center">
          <MessageCircle className="w-5 h-5" />
          {unreadCount > 0 && !isOnLiveChat && (
            <span className="absolute -top-2.5 -right-3 min-w-4.5 h-4.5 px-1 rounded-full bg-error text-error-content text-[10px] font-black leading-none inline-flex items-center justify-center ring-2 ring-base-100">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </span>
      </button>

      {/* Backdrop */}
      <div
        onClick={() => setIsOpen(false)}
        className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] transition-opacity duration-300 ${
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Drawer / Modal Muncul dari Sisi Kanan */}
      <aside
        aria-label="Hubungi Kami"
        className={`fixed top-0 right-0 bottom-0 z-50 w-full max-w-sm bg-base-100 text-base-content shadow-2xl border-l border-base-300 flex flex-col justify-between transition-transform duration-300 ease-out ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div>
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-base-300">
            <div className="flex items-center gap-2 font-bold text-base">
              <MessageCircle className="w-4 h-4 text-primary" />
              <span>Hubungi Kami</span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Tutup"
              className="btn btn-sm btn-circle btn-ghost"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Konten Kontak */}
          <div className="p-5 space-y-3">
            <p className="text-xs opacity-70 mb-4">
              Pilih layanan bantuan untuk terhubung dengan tim kami.
            </p>

            <Link
              href="/live-chat"
              onClick={handleOpenLiveChat}
              className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-base-300 hover:border-primary hover:bg-primary/5 transition"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm">Live Chat</div>
                  <div className="text-xs opacity-65 truncate">
                    {latestPreview
                      ? `${latestPreview.sender}: ${latestPreview.text}`
                      : "Konsultasi, rekomendasi & pesanan"}
                  </div>
                </div>
              </div>
              {unreadCount > 0 && (
                <span className="badge badge-error badge-sm text-white font-bold shrink-0">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </Link>

            <a
              href="https://wa.me/6281213139490?text=Halo%20BikinCetak%2C%20saya%20ingin%20bertanya%20terkait%20layanan%20cetak."
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3.5 p-3.5 rounded-xl border border-base-300 hover:border-primary hover:bg-primary/5 transition"
            >
              <div className="w-10 h-10 rounded-full bg-success/15 text-success flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-sm">CS Layanan Cetak</div>
                <div className="text-xs opacity-65">Fast response (08.00 - 17.00)</div>
              </div>
            </a>

            <a
              href="mailto:info@bikincetak.co.id"
              className="flex items-center gap-3.5 p-3.5 rounded-xl border border-base-300 hover:border-primary hover:bg-primary/5 transition"
            >
              <div className="w-10 h-10 rounded-full bg-info/15 text-info flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-sm">Email Support</div>
                <div className="text-xs opacity-65">info@bikincetak.co.id</div>
              </div>
            </a>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-base-300 text-[11px] opacity-60 text-center">
          BikinCetak • Layanan Pelanggan
        </div>
      </aside>
    </>
  );
}