import type { ActivityField } from "@curio/contracts";
import type { ActivityDraft } from "@/features/activities/activityDraft";

/** A plan in Lisbon that can be published at the tests' NOW, as the form holds it. */
export const readyDraft: ActivityDraft = {
  title: "Sunrise run along the river",
  description: "",
  category: "outdoors",
  start: "2027-01-10T19:30",
  end: "2027-01-10T21:00",
  area: "Cais do Sodré, Lisbon",
  spaces: "8",
  inDeviceTime: false,
  meetingPoint: {
    point: { lat: 38.7056, lng: -9.1447 },
    timeZone: "Europe/Lisbon",
    note: "By the kiosk",
  },
};

type Case = {
  name: string;
  changes: Partial<ActivityDraft>;
  /** The fields that should be refused, in the order they're checked. */
  refused: ActivityField[];
  /** When it's published, if not at NOW. */
  now?: Date;
};

const beforeClocksGoForward = new Date("2027-03-20T12:00:00Z");
const beforeClocksGoBack = new Date("2027-10-20T12:00:00Z");

/** What the form and the server must both say about the same activity (UT-VAL-18). */
export const ACTIVITY_CASES: Case[] = [
  { name: "a plan with nothing wrong", changes: {}, refused: [] },
  {
    name: "a title of 3 characters, a start 15 minutes away and 1 space",
    changes: {
      title: "Run",
      start: "2027-01-10T12:15",
      end: "2027-01-10T13:00",
      spaces: "1",
    },
    refused: [],
  },
  {
    name: "a title of 80 characters, a start 60 days away, 12 hours long, and 20 spaces",
    changes: {
      title: "a".repeat(80),
      start: "2027-03-11T12:00",
      end: "2027-03-12T00:00",
      spaces: "20",
    },
    refused: [],
  },
  {
    name: "a title of 2 characters",
    changes: { title: "Go" },
    refused: ["title"],
  },
  {
    name: "a title of 81 characters",
    changes: { title: "a".repeat(81) },
    refused: ["title"],
  },
  {
    name: "a title with a hidden character",
    changes: { title: `Sunrise${String.fromCodePoint(0x200b)}run` },
    refused: ["title"],
  },
  {
    name: "a description of 1,001 characters",
    changes: { description: "a".repeat(1001) },
    refused: ["description"],
  },
  { name: "no category", changes: { category: "" }, refused: ["category"] },
  {
    name: "a start 14 minutes away",
    changes: { start: "2027-01-10T12:14", end: "2027-01-10T13:00" },
    refused: ["starts_at"],
  },
  {
    name: "a start 61 days away",
    changes: { start: "2027-03-12T12:00", end: "2027-03-12T13:00" },
    refused: ["starts_at"],
  },
  {
    name: "a start the clocks skip",
    now: beforeClocksGoForward,
    changes: { start: "2027-03-28T01:30", end: "2027-03-28T03:00" },
    refused: ["starts_at"],
  },
  {
    name: "a start that happens twice as the clocks go back",
    now: beforeClocksGoBack,
    changes: { start: "2027-10-31T01:30", end: "2027-10-31T03:00" },
    refused: [],
  },
  {
    name: "an end equal to the start",
    changes: { end: "2027-01-10T19:30" },
    refused: ["ends_at"],
  },
  {
    name: "an end before the start",
    changes: { end: "2027-01-10T19:00" },
    refused: ["ends_at"],
  },
  {
    name: "an end 12 hours and a minute after the start",
    changes: { end: "2027-01-11T07:31" },
    refused: ["ends_at"],
  },
  {
    name: "an area of 1 character",
    changes: { area: "L" },
    refused: ["area_label"],
  },
  {
    name: "no spaces",
    changes: { spaces: "0" },
    refused: ["max_participants"],
  },
  {
    name: "one space fewer than none",
    changes: { spaces: "-1" },
    refused: ["max_participants"],
  },
  {
    name: "21 spaces",
    changes: { spaces: "21" },
    refused: ["max_participants"],
  },
  {
    name: "a space and a half",
    changes: { spaces: "1.5" },
    refused: ["max_participants"],
  },
  {
    name: "no meeting point",
    changes: { meetingPoint: null },
    refused: ["meeting_point"],
  },
  {
    name: "a meeting note of 201 characters",
    changes: {
      meetingPoint: { ...readyDraft.meetingPoint!, note: "a".repeat(201) },
    },
    refused: ["meeting_note"],
  },
  {
    name: "a time zone that doesn't exist",
    changes: {
      meetingPoint: {
        ...readyDraft.meetingPoint!,
        timeZone: "Europe/Atlantis",
      },
    },
    refused: ["timezone"],
  },
  {
    name: "several things wrong at once",
    changes: { title: "", category: "", spaces: "" },
    refused: ["title", "category", "max_participants"],
  },
];
