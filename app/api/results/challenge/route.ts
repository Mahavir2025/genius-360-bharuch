import { handleResults } from "@/lib/results/server";

export function POST(request: Request) {
  return handleResults(request, "challenge");
}
