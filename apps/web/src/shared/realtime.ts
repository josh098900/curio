import { reportBrowserError } from "./browser-errors";
import { supabaseSettings } from "./supabase-settings";

/** An access token from the server, and when it expires, in milliseconds. */
export type LiveToken = { token: string; expiresAt: number };

/** A token with less than this left is replaced. Auth's library refreshes a session at 90 seconds. */
const RENEW_BEFORE_MS = 60_000;

/**
 * Listens for one event on a private channel, which the database's rules let only the right people
 * join, until the function it returns is called. supabase-js, the largest part, loads only now.
 *
 * The session cookie is HttpOnly, so `getToken` asks the server for a short-lived access token. The
 * client wants it on every heartbeat, and Realtime drops a client whose token has expired, so the
 * token is kept until it's about to.
 *
 * A notice can be missed: the database gives up on one it can't send, and one sent before
 * `onJoined` isn't repeated. So a page reads its data again each time it joins, which is also after
 * a dropped connection, and never relies on this alone.
 */
export function listen({
  topic,
  event,
  getToken,
  onEvent,
  onJoined,
}: {
  topic: string;
  event: string;
  getToken: () => Promise<LiveToken | null>;
  onEvent: () => void;
  onJoined: () => void;
}): () => void {
  const settings = supabaseSettings();
  if (!settings) return () => {};

  // With no token this time, the client asks again on its next heartbeat.
  const ask = () => getToken().catch(() => null);
  let stop = () => {};
  let stopped = false;
  import("@supabase/supabase-js")
    .then(async ({ createClient }) => {
      let live = await ask();
      if (stopped) return;
      const client = createClient(settings.url, settings.publishableKey, {
        accessToken: async () => {
          if (!live || live.expiresAt - Date.now() < RENEW_BEFORE_MS)
            live = await ask();
          return live?.token ?? null;
        },
      });
      stop = () => void client.removeAllChannels();
      // The token first: a join sent without it is refused, and tried again only later.
      await client.realtime.setAuth();
      if (stopped) return;
      client
        .channel(topic, { config: { private: true } })
        .on("broadcast", { event }, onEvent)
        .subscribe((status) => {
          if (status === "SUBSCRIBED") onJoined();
        });
    })
    .catch(reportBrowserError);
  return () => {
    stopped = true;
    stop();
  };
}
