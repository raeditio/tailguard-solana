import { NextResponse } from "next/server";
import { ACTIONS_CORS_HEADERS } from "@/lib/actions-headers";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTIONS_CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      rules: [
        {
          pathPattern: "/token/*",
          apiPath: "/api/actions/guard?mint=*",
        },
        {
          pathPattern: "/api/actions/**",
          apiPath: "/api/actions/**",
        },
      ],
    },
    { headers: ACTIONS_CORS_HEADERS }
  );
}
