import { NextRequest } from "next/server";
import { POST as portfolioHandler } from "@/app/api/portfolio/route";
import { wrapPaidRoute } from "@/lib/x402";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return wrapPaidRoute(request, undefined, "portfolio", (req) =>
    portfolioHandler(req)
  );
}
