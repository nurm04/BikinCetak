"use server";

import crypto from "crypto";
import redis from "@/lib/redis";
import {
  getPesanChat,
  getRoomChat,
  type PesanChat,
  type RoomChatInfo,
} from "@/services/liveChatService";

const CHAT_CACHE_TTL_SECONDS = 600;
const PER_PAGE = 50;
const REDIS_TIMEOUT_MS = 350;
const MAX_INVALIDATE_PAGES = 25;

export interface CachedChatPagePayload {
  room: RoomChatInfo | null;
  messages: PesanChat[];
  page: number;
  lastPage: number;
  hasMore: boolean;
  error: string | null;
  roomKey: string;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(fallback);
      });
  });
}

function safeRedisGet(key: string): Promise<string | null> {
  return withTimeout(redis.get(key), REDIS_TIMEOUT_MS, null);
}

function safeRedisSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  return withTimeout(
    redis.set(key, value, "EX", ttlSeconds).then(() => undefined),
    REDIS_TIMEOUT_MS,
    undefined
  );
}

function buildRoomKey(room: RoomChatInfo | null, fallbackToken?: string): string {
  const raw = room as unknown as {
    id_room?: string | number;
    id?: string | number;
    customer_id?: string | number;
  } | null;
  const id = raw?.id_room ?? raw?.id ?? raw?.customer_id;

  if (id !== undefined && id !== null && String(id).trim() !== "") {
    return `room_${String(id)}`;
  }
  if (fallbackToken) {
    const hash = crypto
      .createHash("sha256")
      .update(fallbackToken)
      .digest("hex")
      .slice(0, 12);
    return `tok_${hash}`;
  }
  return "room_default";
}

export async function getLiveChatPageCached(params: {
  page?: number;
  forceRefresh?: boolean;
  roomKeyHint?: string;
  includeRoom?: boolean;
}): Promise<CachedChatPagePayload> {
  const targetPage = Math.max(1, params.page ?? 1);
  const includeRoom = params.includeRoom ?? targetPage === 1;

  const roomRes = includeRoom ? await getRoomChat() : null;
  const room = roomRes?.success ? roomRes.data ?? null : null;
  const roomKey = buildRoomKey(room, params.roomKeyHint);
  const cacheKey = `bikincetak:livechat:${roomKey}:p${targetPage}:n${PER_PAGE}`;

  if (!params.forceRefresh) {
    const cached = await safeRedisGet(cacheKey);
    if (cached) {
      try {
        const parsed = JSON.parse(cached) as CachedChatPagePayload;
        return {
          ...parsed,
          room: room ?? parsed.room,
          roomKey,
        };
      } catch {
        // lanjut fetch fresh
      }
    }
  }

  const msgRes = await getPesanChat(targetPage, PER_PAGE);

  if (msgRes.error || !msgRes.data) {
    return {
      room,
      messages: [],
      page: targetPage,
      lastPage: targetPage,
      hasMore: false,
      error: msgRes.error || roomRes?.error || "Gagal memuat pesan chat.",
      roomKey,
    };
  }

  const chrono = [...(msgRes.data.data ?? [])].reverse();
  const lastPage = msgRes.data.last_page ?? targetPage;
  const currentPage = msgRes.data.current_page ?? targetPage;

  const payload: CachedChatPagePayload = {
    room,
    messages: chrono,
    page: currentPage,
    lastPage,
    hasMore: currentPage < lastPage,
    error: null,
    roomKey,
  };

  void safeRedisSet(cacheKey, JSON.stringify(payload), CHAT_CACHE_TTL_SECONDS);
  return payload;
}

export async function invalidateLiveChatCache(roomKey?: string): Promise<void> {
  const targetKey = roomKey || "room_default";
  const keys: string[] = [];
  for (let p = 1; p <= MAX_INVALIDATE_PAGES; p += 1) {
    keys.push(`bikincetak:livechat:${targetKey}:p${p}:n${PER_PAGE}`);
  }
  await withTimeout(
    redis.del(...keys).then(() => undefined),
    REDIS_TIMEOUT_MS,
    undefined
  );
}