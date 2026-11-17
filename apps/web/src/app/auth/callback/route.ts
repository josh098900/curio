import type { NextRequest } from "next/server";
import { finishOAuth } from "../oauth";

export function GET(request: NextRequest) {
  return finishOAuth(request);
}
