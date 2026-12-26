import LiveChatWorkspace from "@/components/shared/LiveChatWorkspace";
import {
  getPesanChat,
  getRoomChat,
  markRoomAsRead,
} from "@/services/liveChatService";

export const dynamic = "force-dynamic";

export default async function LiveChatPage() {
  const [roomRes, pesanRes] = await Promise.all([
    getRoomChat(),
    getPesanChat(1, 30),
  ]);

  if (roomRes.success && roomRes.data?.id_room) {
    await markRoomAsRead();
  }

  const initialError = roomRes.error || pesanRes.error || null;
  const rawMessages = pesanRes.data?.data ?? [];
  // API mengembalikan orderByDesc('created_at') untuk pagination; balikkan agar kronologis
  const initialMessages = [...rawMessages].reverse();

  return (
    <LiveChatWorkspace
      initialRoom={roomRes.data ?? null}
      initialMessages={initialMessages}
      initialHasMore={(pesanRes.data?.current_page ?? 1) < (pesanRes.data?.last_page ?? 1)}
      initialPage={pesanRes.data?.current_page ?? 1}
      initialError={initialError}
    />
  );
}