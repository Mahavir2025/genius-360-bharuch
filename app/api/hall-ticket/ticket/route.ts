import type { NextRequest } from "next/server";
import { getTicket } from "@/lib/hall-ticket/data-service";
import { ApiError, body, config, reply, routeError, text } from "@/lib/hall-ticket/server";

export async function POST(request: NextRequest) {
  try {
    const settings = config();
    const studentRef = text((await body(request)).studentRef);
    if (!studentRef) throw new ApiError("INVALID_INPUT");
    return reply(await getTicket(settings, studentRef));
  } catch (error) {
    return routeError(error);
  }
}
