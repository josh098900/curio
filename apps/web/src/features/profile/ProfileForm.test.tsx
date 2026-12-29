// S07's and S32's form: each refusal beside its field, with "Check the highlighted fields" above
// (UT-ERR-03), and a new photo uploaded into the name that isn't current, then saved with its path.
import { ERROR_MESSAGES, PROFILE_MESSAGES } from "@curio/contracts";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useRouter } from "next/navigation";
import { ana as onboardedAna } from "../../../test/my-profile";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refusal } from "../../../test/answers";
import { saveProfile, uploadPhoto } from "./actions";
import { ProfileForm } from "./ProfileForm";
import { reencode } from "./reencode";

vi.mock("./actions", () => ({ saveProfile: vi.fn(), uploadPhoto: vi.fn() }));
vi.mock("./reencode", () => ({ reencode: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: vi.fn(),
}));

const ana = { ...onboardedAna, onboarded: false };
const push = vi.fn();

function form(profile = ana) {
  render(
    <ProfileForm
      profile={profile}
      countries={[{ code: "PT", name: "Portugal" }]}
      languages={[{ code: "pt", name: "Portuguese" }]}
      submitLabel="Continue"
      next="/onboarding/terms"
    />,
  );
}

/** Chooses a JPEG, which the browser draws again (mocked), and waits for its preview. */
async function choosePhoto() {
  vi.mocked(reencode).mockResolvedValue(new Blob(["jpeg"]));
  fireEvent.change(screen.getByLabelText(/^Photo/), {
    target: {
      files: [new File([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])], "me.jpg")],
    },
  });
  await waitFor(() =>
    expect(document.querySelector('img[src="blob:preview"]')).not.toBeNull(),
  );
}

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  });
}

beforeEach(() => {
  vi.mocked(useRouter).mockReturnValue({ push } as never);
  vi.stubGlobal("URL", { ...URL, createObjectURL: () => "blob:preview" });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("UT-ERR-03 ProfileForm", () => {
  it("UT-ERR-03 each field's message appears beside it, with Check the highlighted fields above", async () => {
    vi.mocked(saveProfile).mockResolvedValue(
      refusal("INVALID_INPUT", {
        display_name: "This is too long",
        home_country: "Check this",
      }),
    );
    form();
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.INVALID_INPUT,
    );
    expect(screen.getByLabelText("Display name")).toHaveAccessibleDescription(
      expect.stringContaining(PROFILE_MESSAGES.display_name),
    );
    expect(screen.getByLabelText(/^Home country/)).toHaveAccessibleDescription(
      "Check this",
    );
  });

  it("UT-ERR-03 a refusal naming no field the form shows still says Check the highlighted fields", async () => {
    vi.mocked(saveProfile).mockResolvedValue(
      refusal("INVALID_INPUT", { input: "Check this" }),
    );
    form();
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.INVALID_INPUT,
    );
  });

  it("uploads a new photo, then saves the profile with its path, then goes on", async () => {
    vi.mocked(uploadPhoto).mockResolvedValue({
      ok: true,
      data: { path: `${ana.id}/avatar` },
    });
    vi.mocked(saveProfile).mockResolvedValue({ ok: true, data: undefined });
    form();
    await choosePhoto();
    await submit();
    expect(saveProfile).toHaveBeenCalledWith(
      expect.objectContaining({ avatarPath: `${ana.id}/avatar` }),
    );
    expect(push).toHaveBeenCalledWith("/onboarding/terms");
  });

  it("names the current photo, so a new one goes into the other name until the save makes it current", async () => {
    vi.mocked(uploadPhoto).mockResolvedValue(
      refusal("INVALID_INPUT", { photo: "invalid" }),
    );
    form({ ...ana, avatarPath: `${ana.id}/avatar` });
    await choosePhoto();
    await submit();
    const sent = vi.mocked(uploadPhoto).mock.calls[0][0] as FormData;
    expect(sent.get("current")).toBe(`${ana.id}/avatar`);
    expect(saveProfile).not.toHaveBeenCalled();
  });

  it.each([
    ["uploading the photo", uploadPhoto],
    ["saving", saveProfile],
  ])(
    "WEB-UI-28 a lost connection while %s says so, and keeps what was typed",
    async (_step, action) => {
      vi.mocked(uploadPhoto).mockResolvedValue({
        ok: true,
        data: { path: `${ana.id}/avatar` },
      });
      vi.mocked(action).mockRejectedValue(new TypeError("offline"));
      form();
      fireEvent.change(screen.getByLabelText("Display name"), {
        target: { value: "Ana M" },
      });
      await choosePhoto();
      await submit();
      expect(screen.getByRole("alert")).toHaveTextContent(
        ERROR_MESSAGES.UNAVAILABLE,
      );
      expect(screen.getByLabelText("Display name")).toHaveValue("Ana M");
      expect(push).not.toHaveBeenCalled();
    },
  );
});
