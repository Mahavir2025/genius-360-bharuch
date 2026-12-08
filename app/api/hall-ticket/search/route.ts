import type { NextRequest } from "next/server";
import { readQuery, search } from "@/lib/hall-ticket/data-service";
import { body, config, reply, routeError } from "@/lib/hall-ticket/server";

export async function POST(request: NextRequest) {
  try {
    const settings = config();
    return reply(await search(settings, readQuery(await body(request))));
  } catch (error) {
    return routeError(error);
  }
}
