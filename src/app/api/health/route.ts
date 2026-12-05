import { NextResponse } from "next/server";
import { getCacheStats, getCoinGeckoTier } from "@/lib/coingecko";

export const dynamic = "force-dynamic";

export async function GET() {
  const tier = getCoinGeckoTier();
  return NextResponse.json({
    status: "ok",
    app: "TailGuard Solana",
    timestamp: new Date().toISOString(),
    dataSourceTier: tier,
    rpcConfigured: Boolean(process.env.SOLANA_RPC_URL?.trim()),
    jupiterKeyConfigured: Boolean(process.env.JUPITER_API_KEY?.trim()),
    cache: getCacheStats(),
    attribution: {
      text: "Data by CoinGecko API",
      url: "https://www.coingecko.com/en/api",
    },
  });
}
