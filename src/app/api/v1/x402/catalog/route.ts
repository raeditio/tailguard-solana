import { NextRequest, NextResponse } from "next/server";
import { getX402Catalog } from "@/lib/x402";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    new URL(request.url).origin;

  return NextResponse.json(getX402Catalog(origin));
}
