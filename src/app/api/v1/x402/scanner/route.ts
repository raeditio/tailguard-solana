import { NextRequest } from "next/server";
import { GET as scannerHandler } from "@/app/api/scanner/route";
import { wrapPaidRoute } from "@/lib/x402";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return wrapPaidRoute(request, undefined, "scanner", (req) =>
    scannerHandler(req)
  );
}
