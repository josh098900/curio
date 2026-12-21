// The browser's live connection (WEB-UI-19), with supabase-js replaced: what channel it joins, whose
// token it carries, and when it asks for another.
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listen, type LiveToken } from "./realtime";

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));

const NOW = new Date("2027-01-10T12:00:00Z").getTime();
const lasting = (token: string, minutes: number): LiveToken => ({
  token,
  expiresAt: NOW + minutes * 60_000,
});

const channel = {
  on: vi.fn(() => channel),
  subscribe: vi.fn((onStatus: (status: string) => void) => {
    channel.status = onStatus;
    return channel;
  }),
  status: (() => {}) as (status: string) => void,
};
const client = {
  realtime: { setAuth: vi.fn(async () => {}) },
  channel: vi.fn(() => channel),
  removeAllChannels: vi.fn(async () => []),
};

const handlers = { onEvent: vi.fn(), onJoined: vi.fn() };
const listenTo = (getToken: () => Promise<LiveToken | null>) =>
  listen({ topic: "user:ana", event: "verification", getToken, ...handlers });

/** The token callback the client was made with. */
const accessToken = () =>
  vi.mocked(createClient).mock.calls[0][2]!.accessToken!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
  vi.mocked(createClient).mockReturnValue(client as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("WEB-UI-19 the live connection", () => {
  it("WEB-UI-19 joins the topic as a private channel and passes its event on", async () => {
    listenTo(async () => lasting("a", 15));
    await vi.waitFor(() => expect(channel.subscribe).toHaveBeenCalled());
    expect(client.channel).toHaveBeenCalledWith("user:ana", {
      config: { private: true },
    });
    expect(channel.on).toHaveBeenCalledWith(
      "broadcast",
      { event: "verification" },
      handlers.onEvent,
    );
    channel.status("CHANNEL_ERROR");
    expect(handlers.onJoined).not.toHaveBeenCalled();
    channel.status("SUBSCRIBED");
    expect(handlers.onJoined).toHaveBeenCalledTimes(1);
  });

  it("WEB-UI-19 joins only once it has its token, since a join without one is refused", async () => {
    let tokenArrives = () => {};
    client.realtime.setAuth.mockReturnValueOnce(
      new Promise((resolve) => (tokenArrives = resolve)),
    );
    listenTo(async () => lasting("a", 15));
    await vi.waitFor(() => expect(client.realtime.setAuth).toHaveBeenCalled());
    expect(client.channel).not.toHaveBeenCalled();
    tokenArrives();
    await vi.waitFor(() => expect(channel.subscribe).toHaveBeenCalled());

    // Stopped while it waits, it never joins.
    client.channel.mockClear();
    client.realtime.setAuth.mockReturnValueOnce(
      new Promise((resolve) => (tokenArrives = resolve)),
    );
    const stop = listenTo(async () => lasting("a", 15));
    await vi.waitFor(() =>
      expect(client.realtime.setAuth).toHaveBeenCalledTimes(2),
    );
    stop();
    tokenArrives();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(client.channel).not.toHaveBeenCalled();
  });

  it("WEB-UI-19 asks for one token however often it's needed, and another only as it runs out", async () => {
    const getToken = vi
      .fn<() => Promise<LiveToken | null>>()
      .mockResolvedValueOnce(lasting("first", 15))
      .mockResolvedValueOnce(lasting("second", 30));
    listenTo(getToken);
    await vi.waitFor(() => expect(createClient).toHaveBeenCalled());
    // The client asks as it's made and as it connects, at once, then on every heartbeat.
    expect(await Promise.all([accessToken()(), accessToken()()])).toEqual([
      "first",
      "first",
    ]);
    vi.setSystemTime(NOW + 13 * 60_000);
    expect(await accessToken()()).toBe("first");
    expect(getToken).toHaveBeenCalledTimes(1);
    vi.setSystemTime(NOW + 14.5 * 60_000);
    expect(await accessToken()()).toBe("second");
    expect(getToken).toHaveBeenCalledTimes(2);
  });

  it("WEB-UI-19 has no token when the server gives none or can't be reached, and asks again next time", async () => {
    const getToken = vi
      .fn<() => Promise<LiveToken | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(lasting("later", 15));
    listenTo(getToken);
    await vi.waitFor(() => expect(createClient).toHaveBeenCalled());
    expect(await accessToken()()).toBeNull();
    expect(await accessToken()()).toBeNull();
    expect(await accessToken()()).toBe("later");
  });

  it("WEB-UI-19 leaves the channel when it stops, and never joins if it stopped first", async () => {
    const stop = listenTo(async () => lasting("a", 15));
    await vi.waitFor(() => expect(channel.subscribe).toHaveBeenCalled());
    stop();
    expect(client.removeAllChannels).toHaveBeenCalledTimes(1);

    vi.mocked(createClient).mockClear();
    listenTo(async () => lasting("a", 15))();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(createClient).not.toHaveBeenCalled();
  });
});
