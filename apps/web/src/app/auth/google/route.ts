import type { NextRequest } from "next/server";
import { startOAuth } from "../oauth";

export function GET(request: NextRequest) {
  return startOAuth(request, "google");
}
