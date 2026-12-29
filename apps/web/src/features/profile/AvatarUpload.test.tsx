// The photo picker (S07, S32): a file is judged by its contents and size before the browser draws
// it again, and refused with a message tied to the field (UT-VAL-17, WEB-UI-09).
import { PHOTO_MAX_BYTES, photoMessage } from "@curio/contracts";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AvatarUpload } from "./AvatarUpload";
import { reencode } from "./reencode";

vi.mock("./reencode", () => ({ reencode: vi.fn() }));

const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const onChoose = vi.fn();

function pick(bytes: number[] | Uint8Array, current: string | null = null) {
  render(
    <AvatarUpload
      current={current}
      name="Ana"
      choice={{ kind: "keep" }}
      onChoose={onChoose}
    />,
  );
  const file = new File([Uint8Array.from(bytes) as BlobPart], "me.png");
  fireEvent.change(screen.getByLabelText(/^Photo/), {
    target: { files: [file] },
  });
}

beforeEach(() => {
  vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:preview" });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("UT-VAL-17 AvatarUpload", () => {
  it("UT-VAL-17 a JPEG of exactly 2 MB is drawn again as the new photo", async () => {
    const drawn = new Blob(["jpeg"], { type: "image/jpeg" });
    vi.mocked(reencode).mockResolvedValue(drawn);
    pick(Uint8Array.from({ length: PHOTO_MAX_BYTES }, (_, i) => JPEG[i] ?? 0));
    await waitFor(() =>
      expect(onChoose).toHaveBeenCalledWith({
        kind: "new",
        photo: drawn,
        preview: "blob:preview",
      }),
    );
  });

  it.each([
    [
      "one byte over 2 MB",
      Uint8Array.from({ length: PHOTO_MAX_BYTES + 1 }, (_, i) => JPEG[i] ?? 0),
      photoMessage("too_large", PHOTO_MAX_BYTES + 1),
    ],
  ])("UT-VAL-17 %s is refused beside the field", async (_, bytes, message) => {
    pick(bytes);
    await waitFor(() =>
      expect(screen.getByLabelText(/^Photo/)).toHaveAccessibleDescription(
        expect.stringContaining(message),
      ),
    );
    expect(reencode).not.toHaveBeenCalled();
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("UT-VAL-17 a file whose contents the browser can't draw is refused", async () => {
    vi.mocked(reencode).mockResolvedValue(null);
    pick(JPEG);
    await waitFor(() =>
      expect(screen.getByLabelText(/^Photo/)).toHaveAccessibleDescription(
        expect.stringContaining(photoMessage("wrong_type", 4)),
      ),
    );
    expect(onChoose).not.toHaveBeenCalled();
  });

  it("UT-VAL-17 a refusal goes when the photo is removed instead", async () => {
    vi.mocked(reencode).mockResolvedValue(null);
    pick(JPEG, "ana/avatar");
    const refusal = photoMessage("wrong_type", 4);
    expect(await screen.findByText(refusal)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    expect(onChoose).toHaveBeenCalledWith({ kind: "none" });
    expect(screen.queryByText(refusal)).toBeNull();
  });

  it("WEB-UI-31 empties its input, or the browser wouldn't say when the same file is chosen again", () => {
    const emptied = vi.spyOn(HTMLInputElement.prototype, "value", "set");
    pick(JPEG);
    expect(emptied).toHaveBeenCalledWith("");
    emptied.mockRestore();
  });
});
