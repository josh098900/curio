// An activity's public point: its exact meeting point snapped to a fixed grid of cells about
// 1.1 km across, at the middle of the cell it falls in (NFR-PRI-01). Never randomly offset: the
// same exact point always gives the same public point, so averaging the points of several
// activities at one place can't uncover it. The database's private.snap_to_grid() is the source of
// truth, and create_activity stores its answer; this gives the same points, so a client can show
// where the public pin will go. location.test.ts holds the two to the same points.
//
// Rows are 0.01 degrees of latitude. Each row is cut into a whole number of equal cells around the
// globe, as many as fit at 0.01 degrees of longitude scaled by the row's middle latitude, so a cell
// is about as wide as it is tall at any latitude instead of narrowing towards the poles; even the
// top row has three. A point's row and cell are rounded down, the same rule either side of zero.
// The sums are in floating point, so a point written exactly on an edge, such as 38.71, can land in
// the row or cell below it; they're written in the same order as the SQL, so both land alike.

/** A type, not an interface, so it passes as JSON. */
export type Point = {
  lat: number;
  lng: number;
};

/** Whether something a client sent is a point on the globe. */
export function isPoint(raw: unknown): raw is Point {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    return false;
  const { lat, lng } = raw as Record<string, unknown>;
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

const ROWS_PER_DEGREE = 100;
const CELLS_AT_EQUATOR = 36000;
// The top row is the last one below the pole, so 90 degrees north falls in it.
const TOP_ROW = 8999;

/** The number of cells around the globe in a row of the grid. */
function cellsInRow(row: number): number {
  const middle = (row + 0.5) / ROWS_PER_DEGREE;
  return Math.floor(CELLS_AT_EQUATOR * Math.cos(middle * (Math.PI / 180)));
}

/** The public point for an exact point: the middle of its grid cell. */
export function snapToGrid({ lat, lng }: Point): Point {
  const row = Math.min(Math.floor(lat * ROWS_PER_DEGREE), TOP_ROW);
  const cells = cellsInRow(row);
  // 180 degrees east is the same line as 180 west; it falls in the row's last cell.
  const cell = Math.min(Math.floor(((lng + 180) * cells) / 360), cells - 1);
  return {
    lat: (row + 0.5) / ROWS_PER_DEGREE,
    lng: ((cell + 0.5) * 360) / cells - 180,
  };
}
