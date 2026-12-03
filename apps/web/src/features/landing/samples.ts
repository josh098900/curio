// S01's sample plans and hosts. Nothing here is real or joinable.
import type { Enums } from "@curio/contracts";

export type Category = Enums<"activity_category">;

export type SamplePlan = {
  category: Category;
  time: string;
  tomorrow?: boolean;
  title: string;
  short: string;
  area: string;
  host: string;
  going: number;
  spacesLeft: number;
  ageBands: string[];
};

export const SAMPLE_CITY = "Lisbon";

export const SAMPLE_PLANS: SamplePlan[] = [
  {
    category: "outdoors",
    time: "7:30 pm",
    title: "Sunset walk to the viewpoint",
    short: "Sunset walk",
    area: "Alfama",
    host: "Ana",
    going: 4,
    spacesLeft: 2,
    ageBands: ["18–24", "25–34"],
  },
  {
    category: "food",
    time: "8:30 pm",
    title: "Petisco crawl through the old bars",
    short: "Petisco crawl",
    area: "Bairro Alto",
    host: "Tom",
    going: 7,
    spacesLeft: 3,
    ageBands: ["25–34"],
  },
  {
    category: "going_out",
    time: "9:00 pm",
    title: "Quiz night at the hostel bar",
    short: "Quiz night",
    area: "Cais do Sodré",
    host: "Leah",
    going: 12,
    spacesLeft: 4,
    ageBands: ["18–24", "25–34"],
  },
  {
    category: "chilled",
    time: "10:00 pm",
    title: "Fado in a small bar",
    short: "Fado night",
    area: "Mouraria",
    host: "Jonas",
    going: 3,
    spacesLeft: 2,
    ageBands: ["25–34", "35–44"],
  },
  {
    category: "outdoors",
    time: "8:00 am",
    tomorrow: true,
    title: "Beginners' surf lesson",
    short: "Surf lesson",
    area: "Carcavelos",
    host: "Aiko",
    going: 2,
    spacesLeft: 2,
    ageBands: ["18–24"],
  },
  {
    category: "day_trips",
    time: "9:15 am",
    tomorrow: true,
    title: "Day trip to Sintra",
    short: "Sintra trip",
    area: "Rossio",
    host: "Priya",
    going: 5,
    spacesLeft: 3,
    ageBands: ["25–34", "35–44"],
  },
];

/** Decorative hosts floating round the headline, each verified: initials and a category's colour. */
export const SAMPLE_PEOPLE: [string, Category][] = [
  ["MR", "outdoors"],
  ["JT", "going_out"],
  ["AS", "food"],
  ["KO", "day_trips"],
  ["PB", "chilled"],
  ["LN", "outdoors"],
  ["DY", "going_out"],
  ["SF", "outdoors"],
  ["BE", "day_trips"],
  ["IA", "chilled"],
];
