import { connection } from "next/server";
import { publication, settings } from "@/lib/results/config";
import { json } from "@/lib/results/server";

export async function GET() {
  await connection();
  const status = publication();
  if (status.open) {
    try {
      settings();
    } catch {
      return json({ open: false });
    }
  }
  return json(status);
}
