// What a form makes of a server action that throws instead of answering.
import { redirect } from "next/navigation";
import { beforeEach, expect, it, vi } from "vitest";
import { refusal } from "../../test/answers";
import { answerOf } from "./answer";
import { reportBrowserError } from "./browser-errors";

vi.mock("./browser-errors", () => ({ reportBrowserError: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

it("UT-ERR-02 a call that throws is UNAVAILABLE, and reported, as the server may never have run", async () => {
  const error = new Error("An unexpected response was received.");
  expect(await answerOf(Promise.reject(error))).toEqual(refusal("UNAVAILABLE"));
  expect(reportBrowserError).toHaveBeenCalledExactlyOnceWith(error);
});

it("lets a redirect go on its way, with nothing reported", async () => {
  const signedOut = async () => redirect("/sign-in");
  await expect(answerOf(signedOut())).rejects.toThrow("NEXT_REDIRECT");
  expect(reportBrowserError).not.toHaveBeenCalled();
});
