// Loading Stripe.js (WEB-UI-18). jsdom runs no scripts, so a test says when each has loaded or failed.
import { afterEach, describe, expect, it, vi } from "vitest";
import { reportBrowserError } from "@/shared/browser-errors";
import { loadStripe } from "./stripe";

vi.mock("@/shared/browser-errors", () => ({ reportBrowserError: vi.fn() }));

const scripts = () =>
  [...document.querySelectorAll("script")].filter(
    ({ src }) => new URL(src).host === "js.stripe.com",
  );

afterEach(() => {
  scripts().forEach((script) => script.remove());
  delete window.Stripe;
  vi.clearAllMocks();
});

describe("WEB-UI-18 Stripe.js", () => {
  it("WEB-UI-18 loads once, from Stripe, with the page's nonce and no fraud signals", async () => {
    const stripe = { verifyIdentity: vi.fn() };
    const loading = loadStripe("pk_test_1", "page-nonce");
    const [script] = scripts();
    expect(new URL(script.src).searchParams.get("advancedFraudSignals")).toBe(
      "false",
    );
    expect(script.nonce).toBe("page-nonce");
    window.Stripe = vi.fn(() => stripe);
    script.dispatchEvent(new Event("load"));
    expect(await loading).toBe(stripe);
    expect(window.Stripe).toHaveBeenCalledWith("pk_test_1");

    await loadStripe("pk_test_1", "page-nonce");
    expect(scripts()).toHaveLength(1);
  });

  it("WEB-UI-18 a script that didn't load is reported, and tried again next time", async () => {
    const failing = loadStripe("pk_test_1");
    scripts()[0].dispatchEvent(new Event("error"));
    await expect(failing).rejects.toThrow();
    expect(reportBrowserError).toHaveBeenCalledTimes(1);
    expect(scripts()).toEqual([]);

    const again = loadStripe("pk_test_1");
    window.Stripe = vi.fn(() => ({ verifyIdentity: vi.fn() }));
    scripts()[0].dispatchEvent(new Event("load"));
    await expect(again).resolves.toBeDefined();
  });

  it("WEB-UI-18 a missing key is reported", async () => {
    window.Stripe = vi.fn(() => {
      throw new Error("Please call Stripe() with your publishable key.");
    });
    await expect(loadStripe("")).rejects.toThrow();
    expect(reportBrowserError).toHaveBeenCalledTimes(1);
  });
});
