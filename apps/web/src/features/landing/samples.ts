// S01's sample plans, near Reykjavík where the campfire scene is set. Nothing here is real or
// joinable.
import type { Enums } from "@curio/contracts";
import type { PlanIcon } from "./pixel/sprites";

export type Category = Enums<"activity_category">;

export type SamplePlan = {
  category: Category;
  /** The pixel icon in the list and in the scene's speech bubbles. */
  icon: PlanIcon;
  time: string;
  tomorrow?: boolean;
  title: string;
  area: string;
  host: string;
  going: number;
  spacesLeft: number;
  ageBands: string[];
};

export const SAMPLE_CITY = "Reykjavík";

export const SAMPLE_PLANS: SamplePlan[] = [
  {
    category: "outdoors",
    icon: "star",
    time: "10:30 pm",
    title: "Northern lights walk",
    area: "Grótta",
    host: "Ana",
    going: 6,
    spacesLeft: 4,
    ageBands: ["18–24", "25–34"],
  },
  {
    category: "going_out",
    icon: "mug",
    time: "8:00 pm",
    title: "Drinks at a harbour bar",
    area: "Old Harbour",
    host: "Tom",
    going: 4,
    spacesLeft: 4,
    ageBands: ["25–34"],
  },
  {
    category: "day_trips",
    icon: "car",
    time: "7:00 am",
    tomorrow: true,
    title: "Carpool to a glacier hike",
    area: "Hlemmur",
    host: "Aiko",
    going: 2,
    spacesLeft: 2,
    ageBands: ["18–24", "25–34"],
  },
  {
    category: "day_trips",
    icon: "iceCave",
    time: "9:00 am",
    tomorrow: true,
    title: "Ice cave tour, shared ride",
    area: "Miðborg",
    host: "Jonas",
    going: 3,
    spacesLeft: 3,
    ageBands: ["25–34", "35–44"],
  },
  {
    category: "chilled",
    icon: "hotSpring",
    time: "6:30 pm",
    title: "Hot spring soak at sunset",
    area: "Laugardalur",
    host: "Priya",
    going: 5,
    spacesLeft: 3,
    ageBands: ["25–34", "35–44"],
  },
  {
    category: "food",
    icon: "hotDog",
    time: "11:00 pm",
    title: "Late-night hot dog run",
    area: "Miðborg",
    host: "Leah",
    going: 3,
    spacesLeft: 5,
    ageBands: ["18–24"],
  },
  {
    category: "going_out",
    icon: "mug",
    time: "9:00 pm",
    title: "Pub quiz, solo teams",
    area: "Laugavegur",
    host: "Kai",
    going: 7,
    spacesLeft: 5,
    ageBands: ["18–24", "25–34"],
  },
  {
    category: "day_trips",
    icon: "car",
    time: "8:30 am",
    tomorrow: true,
    title: "Carpool to Vík's black beach",
    area: "Hlemmur",
    host: "Mia",
    going: 2,
    spacesLeft: 3,
    ageBands: ["25–34"],
  },
];
