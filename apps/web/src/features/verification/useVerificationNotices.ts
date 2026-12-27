import { useRouter } from "next/navigation";
import { startTransition, useEffect, useEffectEvent } from "react";
import { listen } from "@/shared/realtime";
import { liveToken } from "./actions";

/**
 * Keeps the page's state up to date. While `listening`, it reads the state again each time the
 * database sends a notice on the person's own channel, and calls `onNotice`. A notice can be missed,
 * and a check can be finished in another tab, so it also reads it on joining the channel and
 * whenever the page is looked at again.
 */
export function useVerificationNotices({
  userId,
  listening,
  onNotice,
}: {
  userId: string;
  listening: boolean;
  onNotice: () => void;
}) {
  const router = useRouter();
  const readAgain = useEffectEvent(() => router.refresh());
  // Together, so an old state never shows in between.
  const noticeArrived = useEffectEvent(() =>
    startTransition(() => {
      onNotice();
      router.refresh();
    }),
  );

  useEffect(() => {
    if (!listening) return;
    return listen({
      topic: `user:${userId}`,
      event: "verification",
      getToken: async () => {
        const result = await liveToken();
        return result.ok ? result.data : null;
      },
      onEvent: () => noticeArrived(),
      onJoined: () => readAgain(),
    });
  }, [listening, userId]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") readAgain();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);
}
