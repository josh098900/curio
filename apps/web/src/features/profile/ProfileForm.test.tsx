// S07's and S32's form: each refusal beside its field, with "Check the highlighted fields" above
// (UT-ERR-03), and a new photo uploaded only once the fields have passed, then saved with its path.
import { ERROR_MESSAGES, PROFILE_MESSAGES } from "@curio/contracts";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyProfile } from "@/server/profile";
import { saveProfile, uploadPhoto } from "./actions";
import { ProfileForm } from "./ProfileForm";
import { reencode } from "./reencode";

vi.mock("./actions", () => ({ saveProfile: vi.fn(), uploadPhoto: vi.fn() }));
vi.mock("./reencode", () => ({ reencode: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: vi.fn() }));

const ana: MyProfile = {
  id: "c0000000-0000-4000-8000-000000000002",
  displayName: "Ana",
  bio: null,
  avatarPath: null,
  homeCountry: null,
  languages: [],
  verified: false,
  ageBand: null,
  onboarded: false,
};
const push = vi.fn();

function form() {
  render(
    <ProfileForm
      profile={ana}
      countries={[{ code: "PT", name: "Portugal" }]}
      languages={[{ code: "pt", name: "Portuguese" }]}
      submitLabel="Continue"
      next="/onboarding/terms"
    />,
  );
}

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  });
}

const refused = (fields: Record<string, string>) => ({
  ok: false as const,
  code: "INVALID_INPUT" as const,
  message: ERROR_MESSAGES.INVALID_INPUT,
  fields,
});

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
      refused({ display_name: "This is too long", home_country: "Check this" }),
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
    vi.mocked(saveProfile).mockResolvedValue(refused({ input: "Check this" }));
    form();
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent(
      ERROR_MESSAGES.INVALID_INPUT,
    );
  });

  it("a name refused here sends nothing, and uploads no new photo", async () => {
    vi.mocked(reencode).mockResolvedValue(new Blob(["jpeg"]));
    form();
    fireEvent.change(screen.getByLabelText(/^Photo/), {
      target: {
        files: [
          new File([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])], "me.jpg"),
        ],
      },
    });
    await waitFor(() =>
      expect(document.querySelector('img[src="blob:preview"]')).not.toBeNull(),
    );
    fireEvent.change(screen.getByLabelText("Display name"), {
      target: { value: "  " },
    });
    await submit();
    expect(uploadPhoto).not.toHaveBeenCalled();
    expect(saveProfile).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Display name")).toHaveAccessibleDescription(
      expect.stringContaining(PROFILE_MESSAGES.display_name),
    );
  });

  it("uploads a new photo, then saves the profile with its path, then goes on", async () => {
    vi.mocked(reencode).mockResolvedValue(new Blob(["jpeg"]));
    vi.mocked(uploadPhoto).mockResolvedValue({
      ok: true,
      data: { path: `${ana.id}/avatar` },
    });
    vi.mocked(saveProfile).mockResolvedValue({ ok: true, data: undefined });
    form();
    fireEvent.change(screen.getByLabelText(/^Photo/), {
      target: {
        files: [
          new File([Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])], "me.jpg"),
        ],
      },
    });
    await waitFor(() =>
      expect(document.querySelector('img[src="blob:preview"]')).not.toBeNull(),
    );
    await submit();
    expect(saveProfile).toHaveBeenCalledWith(
      expect.objectContaining({ avatarPath: `${ana.id}/avatar` }),
    );
    expect(push).toHaveBeenCalledWith("/onboarding/terms");
  });
});
