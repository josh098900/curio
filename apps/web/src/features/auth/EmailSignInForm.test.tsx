// S02 and S03 in the browser: the form sends what the actions need, shows Auth's refusals beside
// their fields, and offers a code only once Turnstile has given a token, and a new one only once
// Auth would send it (WEB-ACT-13). The actions are stand-ins here; actions.test.ts tests them.
// Turnstile's script and widgets are stand-ins too: the script loads at once, unless a test says it
// fails, and each widget is kept, so a test can pass or fail its check.
import { ERROR_MESSAGES, SIGN_IN_MESSAGES } from "@curio/contracts";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refusal } from "../../../test/answers";
import { requestCode, signInWithCode } from "./actions";
import { EmailSignInForm } from "./EmailSignInForm";

vi.mock("./actions", () => ({
  requestCode: vi.fn(),
  signInWithCode: vi.fn(),
}));

type Widget = { callback(token: string): void; "error-callback"(): void };
const turnstile = vi.hoisted(() => ({
  scriptLoads: true,
  widgets: [] as unknown[],
}));
vi.mock("next/script", () => ({
  default: function Script({
    onReady,
    onError,
  }: {
    onReady: () => void;
    onError: () => void;
  }) {
    useEffect(() => (turnstile.scriptLoads ? onReady() : onError()), []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
  },
}));

const latestWidget = () => turnstile.widgets.at(-1) as Widget;
const passTheCheck = () =>
  act(() => latestWidget().callback("turnstile-token"));
const sendButton = () => screen.getByRole("button", { name: "Send code" });

function showForm() {
  render(
    <EmailSignInForm
      next="/plans"
      siteKey="site-key"
      otherWays={<p>Other ways to sign in</p>}
    />,
  );
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "ana@example.com" },
  });
}

/** Fills in S02 and sends the code, as someone would. */
async function sendCode() {
  showForm();
  passTheCheck();
  await act(async () => fireEvent.click(sendButton()));
}

/** Types the code into S03 and presses Sign in. */
async function enterCode() {
  fireEvent.change(screen.getByLabelText("Code"), {
    target: { value: "123456" },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.mocked(requestCode).mockResolvedValue({ ok: true, data: undefined });
  turnstile.scriptLoads = true;
  turnstile.widgets = [];
  window.turnstile = {
    render: (_container, options) => String(turnstile.widgets.push(options)),
    remove: () => {},
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  delete window.turnstile;
});

describe("WEB-ACT-13 the sign-in form", () => {
  it("WEB-ACT-13 sends the address with the CAPTCHA's token, then offers another code only after 60 seconds", async () => {
    await sendCode();
    expect(requestCode).toHaveBeenCalledWith({
      email: "ana@example.com",
      captchaToken: "turnstile-token",
    });
    expect(
      screen.getByRole("heading", { name: "Enter your code" }),
    ).toHaveFocus();
    expect(
      screen.getByText("You can get a new code in 60 s."),
    ).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(59_000));
    expect(
      screen.getByText("You can get a new code in 1 s."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Get a new code" })).toBeNull();

    act(() => vi.advanceTimersByTime(1_000));
    expect(
      screen.getByRole("button", { name: "Get a new code" }),
    ).toBeInTheDocument();
  });

  it("WEB-ACT-13 a CAPTCHA Auth refused is announced, in place of the general message", async () => {
    vi.mocked(requestCode).mockResolvedValue(
      refusal("INVALID_INPUT", { captcha: SIGN_IN_MESSAGES.captcha_failed }),
    );
    await sendCode();
    expect(screen.getByRole("alert")).toHaveTextContent(
      SIGN_IN_MESSAGES.captcha_failed,
    );
  });

  it("WEB-ACT-13 Send code and Get a new code stay disabled until the check gives a token", async () => {
    showForm();
    expect(sendButton()).toBeDisabled();
    passTheCheck();
    expect(sendButton()).toBeEnabled();

    await act(async () => fireEvent.click(sendButton()));
    act(() => vi.advanceTimersByTime(60_000));
    const again = screen.getByRole("button", { name: "Get a new code" });
    expect(again).toBeDisabled();
    passTheCheck();
    expect(again).toBeEnabled();
  });

  it("WEB-UI-28 a lost connection says so, keeps the address, and asks for a fresh check, as a token works once", async () => {
    vi.mocked(requestCode).mockRejectedValueOnce(new TypeError("offline"));
    await sendCode();
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.UNAVAILABLE,
    );
    expect(screen.getByLabelText("Email address")).toHaveValue(
      "ana@example.com",
    );
    expect(turnstile.widgets).toHaveLength(2);
    expect(sendButton()).toBeDisabled();
  });

  it("WEB-ACT-13 a check that fails says so, and Try again mounts a fresh widget", async () => {
    showForm();
    act(() => latestWidget()["error-callback"]());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The check didn't finish.",
    );
    expect(sendButton()).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(turnstile.widgets).toHaveLength(2);
    expect(screen.queryByRole("alert")).toBeNull();
    passTheCheck();
    expect(sendButton()).toBeEnabled();
  });

  it("WEB-ACT-13 a check whose script doesn't load says so, with a way to try again", () => {
    turnstile.scriptLoads = false;
    showForm();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The check didn't finish.",
    );
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
    expect(sendButton()).toBeDisabled();
  });

  it("WEB-ACT-13 a site key Cloudflare refuses says so, and leaves the other ways to sign in", () => {
    window.turnstile!.render = () => {
      throw new Error("Invalid input for parameter sitekey");
    };
    showForm();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The check didn't finish.",
    );
    expect(screen.getByText("Other ways to sign in")).toBeInTheDocument();
    expect(sendButton()).toBeDisabled();
  });

  it("WEB-ACT-13 the address can't change while its code is sent, and S03 uses the one the code went to", async () => {
    let answer: (result: { ok: true; data: undefined }) => void = () => {};
    vi.mocked(requestCode).mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    showForm();
    passTheCheck();
    act(() => fireEvent.click(sendButton()));
    const field = screen.getByLabelText("Email address");
    expect(field).toHaveAttribute("readonly");
    fireEvent.change(field, { target: { value: "bo@example.com" } });
    await act(async () => answer({ ok: true, data: undefined }));

    expect(screen.getByText(/emailed a six-digit code/)).toHaveTextContent(
      "ana@example.com",
    );
    await enterCode();
    expect(signInWithCode).toHaveBeenCalledWith({
      email: "ana@example.com",
      code: "123456",
      next: "/plans",
    });
    act(() => vi.advanceTimersByTime(60_000));
    passTheCheck();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Get a new code" }));
    });
    expect(requestCode).toHaveBeenLastCalledWith({
      email: "ana@example.com",
      captchaToken: "turnstile-token",
    });
  });
});

describe("WEB-ACT-08 a code that can't sign in", () => {
  it("WEB-ACT-08 a wrong or expired code says so beside the field", async () => {
    vi.mocked(signInWithCode).mockResolvedValue(
      refusal("INVALID_INPUT", { code: SIGN_IN_MESSAGES.code_rejected }),
    );
    await sendCode();
    await enterCode();
    expect(screen.getByLabelText("Code")).toHaveAccessibleDescription(
      SIGN_IN_MESSAGES.code_rejected,
    );
  });

  it("WEB-UI-28 a lost connection says so, and keeps the code", async () => {
    vi.mocked(signInWithCode).mockRejectedValue(new TypeError("offline"));
    await sendCode();
    await enterCode();
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.UNAVAILABLE,
    );
    expect(screen.getByLabelText("Code")).toHaveValue("123456");
  });
});
