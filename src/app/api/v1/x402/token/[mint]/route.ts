import { NextRequest } from "next/server";
import { GET as tokenAuditHandler } from "@/app/api/token/[mint]/route";
import { wrapPaidRoute } from "@/lib/x402";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  return wrapPaidRoute(request, context, "token", (req, ctx) =>
    tokenAuditHandler(req, ctx)
  );
}
