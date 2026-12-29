// S18 in the browser: each state from what the server says (WEB-UI-17), Start and Stripe's window
// (WEB-UI-18), and the live result (WEB-UI-19). The actions, Stripe and the live connection are
// stand-ins; their own tests and the journeys cover them.
import { ERROR_MESSAGES, type ErrorCode } from "@curio/contracts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyVerification } from "@/server/verification";
import { listen } from "@/shared/realtime";
import { startVerification } from "./actions";
import { loadStripe } from "./stripe";
import { VerifiedGuard } from "./VerifiedGuard";
import { VerifyIdCard } from "./VerifyIdCard";

vi.mock("./actions", () => ({
  startVerification: vi.fn(),
  liveToken: vi.fn(),
}));
vi.mock("./stripe", () => ({ loadStripe: vi.fn() }));
vi.mock("@/shared/realtime", () => ({ listen: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: vi.fn() }));

const refresh = vi.fn();
const stop = vi.fn();
/** Stripe's window: open until a test closes it. */
let closeWindow: (result: { error?: object }) => Promise<void>;
const verifyIdentity = vi.fn(
  () =>
    new Promise<{ error?: object }>((resolve) => {
      closeWindow = (result) => act(async () => resolve(result));
    }),
);

function card(
  verification: Partial<MyVerification> = {},
  { suspended = false, next = "/" } = {},
) {
  return (
    <VerifyIdCard
      verification={{
        status: "unverified",
        checking: false,
        reason: null,
        triesLeft: 3,
        nextTryInHours: null,
        ...verification,
      }}
      userId="ana"
      ageBand="25-34"
      suspended={suspended}
      account={<p>Signed in as ana@example.com.</p>}
      next={next}
      publishableKey="pk_test_1"
      nonce="page-nonce"
    />
  );
}

const press = (name: string) =>
  act(async () => fireEvent.click(screen.getByRole("button", { name })));
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
/** The live connection's handlers, as the card gave them. */
const live = () => vi.mocked(listen).mock.calls.at(-1)![0];
const refuse = (code: ErrorCode) =>
  vi.mocked(startVerification).mockResolvedValueOnce({
    ok: false,
    code,
    message: ERROR_MESSAGES[code],
    fields: {},
  });

const CHECKING = "We're still checking your ID";
const RETRY = "Try again with another document";
const expired = {
  status: "requires_input",
  reason: "document_expired",
  triesLeft: 2,
} as const;

beforeEach(() => {
  vi.mocked(loadStripe).mockResolvedValue({ verifyIdentity });
  vi.mocked(useRouter).mockReturnValue({ refresh } as never);
  vi.mocked(listen).mockReturnValue(stop);
  vi.mocked(startVerification).mockResolvedValue({
    ok: true,
    data: { clientSecret: "vs_1_secret_2" },
  });
});
afterEach(() => vi.clearAllMocks());

describe("WEB-UI-17 S18's states", () => {
  it("WEB-UI-17 before the check: what's checked, what Curio keeps, whose account it is, and Start", () => {
    render(card());
    expect(heading()).toBe("Verify your ID");
    for (const line of [
      "A photo ID: passport, ID card or driving licence",
      "A selfie, matched to the photo on your ID",
      "The result, its date and your age band, such as 25–34",
      "Never your ID images or your date of birth",
      "Signed in as ana@example.com.",
    ])
      expect(screen.getByText(line)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Read the privacy notice" }),
    ).toHaveAttribute("href", "/privacy");
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
    expect(screen.queryByText(/tr(y|ies) left/)).toBeNull();
    // Nothing of Stripe's runs for someone only reading.
    expect(loadStripe).not.toHaveBeenCalled();
  });

  it("WEB-UI-17 a check started but not submitted can start again, with the tries left", () => {
    render(card({ status: "pending", triesLeft: 2, nextTryInHours: 8 }));
    expect(heading()).toBe("Verify your ID");
    expect(screen.getByText("2 tries left")).toBeVisible();
  });

  it.each<[string, Partial<MyVerification>, string, RegExp, string]>([
    [
      "a check being looked at",
      { status: "pending", checking: true },
      CHECKING,
      /come back here to see the result\.$/,
      "Keep browsing",
    ],
    [
      "verified",
      { status: "verified" },
      "Your ID is verified",
      /your age band, 25–34\.$/,
      "Back to Discover",
    ],
    [
      "refused, under 18",
      { status: "refused", reason: "under_18" },
      "In-person features aren't available",
      /^Curio is for adults 18 and over/,
      "Back to Discover",
    ],
    [
      "refused, consent declined",
      { status: "refused", reason: "consent_declined" },
      "In-person features aren't available",
      /^You declined the ID check/,
      "Back to Discover",
    ],
    [
      "no tries left, for hours",
      { status: "requires_input", triesLeft: 0, nextTryInHours: 6 },
      "You've used your 3 tries",
      /^You can try again in about 6 hours\./,
      "Back to Discover",
    ],
    [
      "no tries left, for an hour",
      { status: "pending", triesLeft: 0, nextTryInHours: 1 },
      "You've used your 3 tries",
      /^You can try again in about 1 hour\./,
      "Back to Discover",
    ],
  ])("WEB-UI-17 %s offers no new check", (_, state, title, text, link) => {
    render(card(state));
    expect(heading()).toBe(title);
    expect(screen.getByText(text)).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link", { name: link })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it.each<[string, Partial<MyVerification>, string, string]>([
    ["an expired document", expired, "The document has expired", RETRY],
    [
      "a selfie that didn't match",
      { status: "requires_input", reason: "selfie_face_mismatch" },
      "Your selfie didn't match the photo on your ID",
      "Try again",
    ],
    [
      "an unreadable date of birth",
      { status: "requires_input", reason: "age_unreadable" },
      "We couldn't read your date of birth, so please verify again",
      "Try again",
    ],
    [
      "a reason without words of its own",
      { status: "requires_input", reason: "document_unverified_other" },
      "We couldn't check your ID",
      "Try again",
    ],
    [
      "a revoked verification",
      { status: "revoked" },
      "Your verification was revoked",
      "Verify again",
    ],
  ])(
    "WEB-UI-17 %s can be checked again, beside whose account it is",
    (_, state, title, button) => {
      render(card({ ...state, triesLeft: 1 }));
      expect(heading()).toBe(title);
      expect(screen.getByText("1 try left")).toBeVisible();
      expect(screen.getByText("Signed in as ana@example.com.")).toBeVisible();
      expect(screen.getByRole("button", { name: button })).toBeEnabled();
      if (state.reason)
        expect(document.body.textContent).not.toContain(state.reason);
    },
  );

  it("WEB-UI-17 once verified, leads back to where someone was asked to verify", () => {
    render(card({ status: "verified" }, { next: "/activities/a1" }));
    expect(
      screen.getByRole("link", { name: "Back to the activity" }),
    ).toHaveAttribute("href", "/activities/a1");
  });

  it("WEB-UI-17 a suspended account hears that first, even when verified", () => {
    render(card({ status: "verified" }, { suspended: true }));
    expect(heading()).toBe(ERROR_MESSAGES.SUSPENDED);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("WEB-UI-18 Start and Stripe's window", () => {
  it("WEB-UI-18 opens Stripe's window with the check's secret, and shows Checking once submitted", async () => {
    render(card());
    await press("Start");
    expect(loadStripe).toHaveBeenCalledWith("pk_test_1", "page-nonce");
    expect(startVerification).toHaveBeenCalledWith({ account: "ana" });
    expect(verifyIdentity).toHaveBeenCalledWith("vs_1_secret_2");
    // One check at a time.
    expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
    await closeWindow({});
    expect(heading()).toBe(CHECKING);
    expect(refresh).toHaveBeenCalled();
  });

  it("WEB-UI-18 a window closed without submitting leaves Start as it was, with the state read again", async () => {
    render(card());
    await press("Start");
    await closeWindow({ error: {} });
    expect(heading()).toBe("Verify your ID");
    expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
    expect(refresh).toHaveBeenCalled();
  });

  it.each<ErrorCode>([
    "NOT_VERIFIED",
    "RATE_LIMITED",
    "ALREADY_VERIFIED",
    "VERIFICATION_FINAL",
    "SUSPENDED",
  ])(
    "WEB-UI-18 %s means the page is out of date, so it reads the state again",
    async (code) => {
      refuse(code);
      render(card());
      await press("Start");
      expect(refresh).toHaveBeenCalled();
      expect(verifyIdentity).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it("WEB-UI-18 so does a page that names someone else's account", async () => {
    vi.mocked(startVerification).mockResolvedValue({
      ok: true,
      data: { clientSecret: null },
    });
    render(card());
    await press("Start");
    expect(refresh).toHaveBeenCalled();
    expect(verifyIdentity).not.toHaveBeenCalled();
  });

  it.each<ErrorCode>(["UNAVAILABLE", "NOT_ALLOWED"])(
    "WEB-UI-18 %s says why, reads the tries again, and can be tried again",
    async (code) => {
      refuse(code);
      render(card());
      await press("Start");
      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent("We couldn't start the check");
      expect(alert).toHaveTextContent(ERROR_MESSAGES[code]);
      // A start that fails can still have used a try.
      expect(refresh).toHaveBeenCalled();
      await press("Try again");
      expect(verifyIdentity).toHaveBeenCalled();
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it("WEB-UI-18 without Stripe.js or its key, no check starts and no try is used", async () => {
    vi.mocked(loadStripe).mockRejectedValue(new Error("Stripe.js"));
    render(card());
    await press("Start");
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.UNAVAILABLE,
    );
    expect(startVerification).not.toHaveBeenCalled();
  });
});

describe("WEB-UI-19 the result, live", () => {
  it("WEB-UI-19 listens on the person's own channel only while a result can come", async () => {
    const { rerender } = render(card());
    expect(listen).not.toHaveBeenCalled();
    await press("Start");
    expect(live()).toMatchObject({ topic: "user:ana", event: "verification" });
    await closeWindow({});
    rerender(card({ status: "pending", checking: true }));
    expect(listen).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    rerender(card({ status: "verified" }));
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("WEB-UI-19 declining consent closes the window without submitting, and its result still arrives", async () => {
    const { rerender } = render(card());
    await press("Start");
    await closeWindow({ error: { code: "consent_declined" } });
    expect(stop).not.toHaveBeenCalled();
    await act(async () => live().onEvent());
    rerender(card({ status: "refused", reason: "consent_declined" }));
    expect(heading()).toBe("In-person features aren't available");
  });

  it("WEB-UI-19 a result replaces Checking, even one with the same reason as the last", async () => {
    render(card(expired));
    await press(RETRY);
    await closeWindow({});
    expect(heading()).toBe(CHECKING);
    await act(async () => live().onEvent());
    expect(heading()).toBe("The document has expired");
  });

  // Stripe keeps the last reason until the new try is submitted, so nothing changes at Start, and the
  // page always reads the state once as it joins the channel.
  it.each([
    ["the last reason", expired],
    [
      "no tries left, on the last one",
      { ...expired, triesLeft: 0, nextTryInHours: 8 },
    ],
  ])(
    "WEB-UI-19 reading %s again after submitting isn't taken for a result",
    async (_, state) => {
      const { rerender } = render(card({ ...expired, triesLeft: 1 }));
      await press(RETRY);
      await act(async () => live().onJoined());
      rerender(card(state));
      await closeWindow({});
      expect(heading()).toBe(CHECKING);
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      rerender(card(state));
      expect(heading()).toBe(CHECKING);
    },
  );

  it("WEB-UI-19 nor is the notice Start itself can cause", async () => {
    const { rerender } = render(card({ ...expired, triesLeft: 1 }));
    await press(RETRY);
    // The new check has cleared the last reason, used the last try, and isn't submitted yet.
    await act(async () => live().onEvent());
    rerender(card({ status: "pending", triesLeft: 0, nextTryInHours: 8 }));
    await closeWindow({});
    expect(heading()).toBe(CHECKING);
    rerender(card({ ...expired, triesLeft: 0, nextTryInHours: 8 }));
    expect(heading()).toBe("You've used your 3 tries");
  });

  it("WEB-UI-19 a result that beat the window's closing isn't hidden by Checking", async () => {
    const { rerender } = render(card());
    await press("Start");
    await act(async () => live().onEvent());
    await closeWindow({});
    rerender(card(expired));
    expect(heading()).toBe("The document has expired");
  });

  it("WEB-UI-19 a result whose notice was missed shows once the state is read again", async () => {
    const { rerender } = render(card());
    await press("Start");
    await closeWindow({});
    refresh.mockClear();
    await act(async () => live().onJoined());
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(refresh).toHaveBeenCalledTimes(2);
    rerender(card(expired));
    expect(heading()).toBe("The document has expired");
  });
});

describe("WEB-UI-02 VerifiedGuard", () => {
  it("WEB-UI-02 shows its content only to someone verified, and the way to verify to anyone else", () => {
    const { rerender } = render(
      <VerifiedGuard standing="unverified" next="/create">
        <button>Join</button>
      </VerifiedGuard>,
    );
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
    expect(screen.getByText(ERROR_MESSAGES.NOT_VERIFIED)).toBeVisible();
    expect(screen.getByRole("link", { name: "Verify my ID" })).toHaveAttribute(
      "href",
      "/verify?next=%2Fcreate",
    );
    rerender(
      <VerifiedGuard standing="verified" next="/create">
        <button>Join</button>
      </VerifiedGuard>,
    );
    expect(screen.getByRole("button", { name: "Join" })).toBeVisible();
  });

  it("WEB-UI-02 offers someone refused no new check, only where to see why", () => {
    render(
      <VerifiedGuard standing="refused" next="/create">
        <button>Join</button>
      </VerifiedGuard>,
    );
    expect(screen.queryByRole("button", { name: "Join" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Verify my ID" })).toBeNull();
    expect(screen.getByRole("link", { name: "See why" })).toHaveAttribute(
      "href",
      "/verify?next=%2Fcreate",
    );
  });

  it("WEB-UI-02 tells someone whose check is running so, rather than asking them to verify", () => {
    render(
      <VerifiedGuard standing="checking" next="/create">
        <button>Join</button>
      </VerifiedGuard>,
    );
    expect(heading()).toBe(CHECKING);
    expect(screen.queryByRole("link", { name: "Verify my ID" })).toBeNull();
  });
});
