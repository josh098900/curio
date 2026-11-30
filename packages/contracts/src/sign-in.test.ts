// WEB-ACT-04 for sign-in: invalid input gets a field message before anything reaches Auth. The
// web app's actions use these checks; their own tests show nothing is sent.
import { describe, expect, it } from "vitest";
import { checkCode, checkEmail } from "./sign-in";

const cp = (...points: number[]) => String.fromCodePoint(...points);

describe("WEB-ACT-04 the sign-in checks", () => {
  it("WEB-ACT-04 an email address is kept trimmed", () => {
    expect(checkEmail("  ana@example.com ")).toEqual({
      value: "ana@example.com",
    });
  });

  it.each([
    [undefined, "required"],
    ["   ", "required"],
    ["ana", "invalid"],
    ["ana@example", "invalid"],
    ["ana smith@example.com", "invalid"],
    [`ana${cp(0x200b)}@example.com`, "invalid"],
    [`${"a".repeat(243)}@example.com`, "too_long"],
  ])("WEB-ACT-04 the email %j is refused as %s", (raw, rule) => {
    expect(checkEmail(raw)).toEqual({ rule });
  });

  it("WEB-ACT-04 an address of 254 characters, the most mail allows, is kept", () => {
    const longest = `${"a".repeat(242)}@example.com`;
    expect(checkEmail(longest)).toEqual({ value: longest });
  });

  it("WEB-ACT-04 a code pasted with spaces is kept as its six digits", () => {
    expect(checkCode(" 123 456 ")).toEqual({ value: "123456" });
  });

  it.each([
    [undefined, "required"],
    ["", "required"],
    ["12345", "invalid"],
    ["1234567", "invalid"],
    ["12345a", "invalid"],
    [`${cp(0x0661)}23456`, "invalid"],
  ])("WEB-ACT-04 the code %j is refused as %s", (raw, rule) => {
    expect(checkCode(raw)).toEqual({ rule });
  });
});
