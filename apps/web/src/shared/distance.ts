/**
 * A distance as people read it: "950 m", "1.4 km", "12 km". Public points are only roughly where an
 * activity is, so short ones go up in steps of 50 m.
 */
export function distanceText(metres: number): string {
  const rounded = Math.max(50, Math.round(metres / 50) * 50);
  if (rounded < 1000) return `${rounded} m`;
  const km = metres / 1000;
  return `${Number(km.toFixed(km < 9.95 ? 1 : 0))} km`;
}
