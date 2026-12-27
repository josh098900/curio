// What people see of an activity before they join it: its host, how full it is and roughly where.
// The generated types have every column a function returns as never null, and jsonb as any JSON, so
// these put both right.

import type { Database } from "./database.types";

type Functions = Database["public"]["Functions"];

type SummaryFields = {
  host_avatar_path: string | null;
  /** Null for a traveller's activity, or while the hostel isn't approved. */
  hostel_id: string | null;
  hostel_name: string | null;
  /** How many of the people going are in each band, such as 25-34. Someone may have no band. */
  age_bands: Record<string, number>;
};

type Corrected<Row> = Omit<Row, keyof SummaryFields> & SummaryFields;

/** What activity_public_summary gives. */
export type ActivitySummary = Corrected<
  Functions["activity_public_summary"]["Returns"][number]
>;

/** One of nearby_activities' results, with its public point and its summary. */
export type NearbyActivity = Corrected<
  Functions["nearby_activities"]["Returns"][number]
>;
