// Who gets the form for changing an activity, and until when (WEB-UI-33).
import type { ActivityDetails } from "@curio/contracts";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hostedWalk } from "../../../../../../test/activities";
import { NOW } from "../../../../../../test/fake-supabase";
import { ana } from "../../../../../../test/my-profile";
import { activityDetails } from "@/server/activities";
import { requireOnboarded } from "@/server/profile";
import Page from "./page";

vi.mock("@/server/profile", () => ({ requireOnboarded: vi.fn() }));
vi.mock("@/server/activities", () => ({ activityDetails: vi.fn() }));
vi.mock("@/features/activities/EditActivityForm", () => ({
  EditActivityForm: () => <form aria-label="Edit activity" />,
}));

const open = () =>
  Page({
    params: Promise.resolve({ id: hostedWalk.id }),
    searchParams: Promise.resolve({}),
  });
const found = (activity: Partial<ActivityDetails> | null) =>
  vi.mocked(activityDetails).mockResolvedValue(
    activity && {
      activity: { ...hostedWalk, host_id: ana.id, ...activity },
      readAt: NOW.getTime(),
    },
  );
const isNotFound = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };

beforeEach(() => {
  vi.mocked(requireOnboarded).mockResolvedValue(ana);
});
afterEach(() => {
  vi.resetAllMocks();
});

it("WEB-UI-33 the host gets the form", async () => {
  found({});
  render(await open());
  expect(screen.getByRole("form", { name: "Edit activity" })).toBeVisible();
});

it("WEB-UI-33 someone else finds no page, going to it or not, nor does anyone who can't see it", async () => {
  found({ host_id: "hal", has_joined: true });
  await expect(open()).rejects.toMatchObject(isNotFound);
  found(null);
  await expect(open()).rejects.toMatchObject(isNotFound);
});

it.each<[string, Partial<ActivityDetails>]>([
  ["it has started", { starts_at: "2027-01-10T11:00:00Z" }],
  ["it's cancelled", { status: "cancelled" }],
])(
  "WEB-UI-33 once %s, says it can't be changed and leads back to it",
  async (_, activity) => {
    found(activity);
    render(await open());
    expect(screen.queryByRole("form")).toBeNull();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "This can't be changed now",
      }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Back to the activity" }),
    ).toHaveAttribute("href", `/activities/${hostedWalk.id}`);
  },
);
