import type { NextRequest } from "next/server";
import { getOptions } from "@/lib/hall-ticket/data-service";
import { ApiError, config, reply, routeError, text } from "@/lib/hall-ticket/server";

export async function GET(request: NextRequest) {
  try {
    const settings = config();
    const params = request.nextUrl.searchParams;
    if (params.get("filters") !== "1") return reply({ mode: settings.mode });

    const standard = text(params.get("standard") ?? "");
    const medium = text(params.get("medium") ?? "");
    if (medium && !standard) throw new ApiError("INVALID_INPUT");
    return reply({ mode: settings.mode, options: await getOptions(settings, standard, medium) });
  } catch (error) {
    return routeError(error);
  }
}
