// The frame around the (app) group's pages and the 404: the shell for someone signed in, with
// desktop's profile menu, and a plain page otherwise (T15, T18).
import { render, screen } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { myProfile, type MyProfile } from "@/server/profile";
import { currentUser } from "@/server/session";
import { ShellIfSignedIn } from "./frame";

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(),
  unstable_rethrow: vi.fn(),
}));
vi.mock("@/server/session", () => ({ currentUser: vi.fn() }));
vi.mock("@/server/profile", () => ({ myProfile: vi.fn() }));
vi.mock("@/features/auth/actions", () => ({ signOut: vi.fn() }));

const ana: MyProfile = {
  id: "c0000000-0000-4000-8000-000000000002",
  displayName: "Ana",
  bio: null,
  avatarPath: null,
  homeCountry: null,
  languages: [],
  verified: false,
  ageBand: null,
  onboarded: true,
};

async function frame() {
  render(await ShellIfSignedIn({ children: <p>The page</p> }));
}

beforeEach(() => vi.mocked(usePathname).mockReturnValue("/"));
afterEach(() => vi.resetAllMocks());

describe("ShellIfSignedIn", () => {
  it("shows the shell, with the profile menu, to someone signed in", async () => {
    vi.mocked(currentUser).mockResolvedValue({ id: ana.id });
    vi.mocked(myProfile).mockResolvedValue(ana);
    await frame();
    expect(screen.getAllByRole("navigation", { name: "Main" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Ana" })).toBeInTheDocument();
    expect(screen.getByText("The page")).toBeInTheDocument();
  });

  it("renders the plain page, still showing it, when Auth can't answer", async () => {
    vi.mocked(currentUser).mockRejectedValue(new Error("UNAVAILABLE"));
    await frame();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByText("The page")).toBeInTheDocument();
  });

  it("still shows the shell, without the profile menu, when the profile can't be read", async () => {
    vi.mocked(currentUser).mockResolvedValue({ id: ana.id });
    vi.mocked(myProfile).mockRejectedValue(new Error("UNAVAILABLE"));
    await frame();
    expect(screen.getAllByRole("navigation", { name: "Main" })).toHaveLength(2);
    expect(
      screen.queryByRole("button", { name: "Ana" }),
    ).not.toBeInTheDocument();
  });
});
