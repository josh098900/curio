// The browser reports what nothing else caught, loading Sentry only then.
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserErrorReporter, reportBrowserError } from "./browser-errors";
import { reportInBrowser } from "./browser-sentry";

vi.mock("./browser-sentry", () => ({ reportInBrowser: vi.fn() }));

/** Long enough for a report to have been sent. */
const nothingElse = () => new Promise((resolve) => setTimeout(resolve, 10));

describe("reporting from the browser", () => {
  beforeEach(() =>
    vi.stubEnv(
      "NEXT_PUBLIC_SENTRY_DSN",
      "https://public@o0.ingest.de.sentry.io/1",
    ),
  );
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("UT-ERR-02 reports an uncaught error and an unhandled rejection", async () => {
    render(<BrowserErrorReporter />);
    const error = new Error("uncaught");
    const reason = new Error("rejected");
    window.dispatchEvent(new ErrorEvent("error", { error }));
    window.dispatchEvent(
      Object.assign(new Event("unhandledrejection"), { reason }),
    );
    await vi.waitFor(() => expect(reportInBrowser).toHaveBeenCalledTimes(2));
    expect(reportInBrowser).toHaveBeenCalledWith(error);
    expect(reportInBrowser).toHaveBeenCalledWith(reason);
  });

  it("UT-ERR-02 leaves an error from the server alone, since the server reported it", async () => {
    reportBrowserError(Object.assign(new Error("server"), { digest: "1234" }));
    await nothingElse();
    expect(reportInBrowser).not.toHaveBeenCalled();
  });

  it.each(["", undefined])(
    "UT-ERR-02 reports a server error with digest %j, which the server didn't report",
    async (digest) => {
      const error = Object.assign(new Error("server"), { digest });
      reportBrowserError(error);
      await nothingElse();
      expect(reportInBrowser).toHaveBeenCalledExactlyOnceWith(error);
    },
  );

  it("UT-ERR-02 sends nothing without a DSN, and doesn't load Sentry", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    render(<BrowserErrorReporter />);
    window.dispatchEvent(new ErrorEvent("error", { error: new Error("x") }));
    await nothingElse();
    expect(reportInBrowser).not.toHaveBeenCalled();
  });
});
