// What people see of an activity: its host, how full it is and roughly where, and once they're going,
// where to meet and who else is. The generated types have every column a function returns as never
// null, and jsonb as any JSON, so these put both right.

import type { Database } from "./database.types";

type Functions = Database["public"]["Functions"];

/** How an activity stands. Someone cancels it; the rest follows from the time and who has joined. */
export type ActivityStatus =
  "scheduled" | "full" | "in_progress" | "completed" | "cancelled";

type SummaryFields = {
  status: ActivityStatus;
  host_avatar_path: string | null;
  /** Null for a traveller's activity, or while the hostel isn't approved. */
  hostel_id: string | null;
  hostel_name: string | null;
  /** How many of the people going are in each band, such as 25-34. Someone may have no band. */
  age_bands: Record<string, number>;
};

type Corrected<Row, Fields = SummaryFields> = Omit<Row, keyof Fields> & Fields;

/** What activity_public_summary gives. */
export type ActivitySummary = Corrected<
  Functions["activity_public_summary"]["Returns"][number]
>;

/** One of nearby_activities' results, with its public point and its summary. */
export type NearbyActivity = Corrected<
  Functions["nearby_activities"]["Returns"][number]
>;

/** Someone going. There's no name for someone whose profile can't be seen. */
export type PersonGoing = {
  id: string;
  name: string | null;
  avatar_path: string | null;
};

/** What activity_details gives: everything the activity's page shows. */
export type ActivityDetails = Corrected<
  Functions["activity_details"]["Returns"][number],
  SummaryFields & {
    description: string | null;
    /** Only for the host and the people going, until a day after it ends. */
    exact_lat: number | null;
    exact_lng: number | null;
    meeting_note: string | null;
    /** Only for the host and the people going, in the order they joined. */
    going: PersonGoing[] | null;
    /** Only for the host and everyone with a place, where the host or an admin gave one. */
    cancel_reason: string | null;
  }
>;

/** One of my_plans' activities, which the caller hosts or is going to. */
export type Plan = Corrected<
  Functions["my_plans"]["Returns"][number],
  { hostel_name: string | null; status: ActivityStatus }
>;
