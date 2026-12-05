import { NextRequest, NextResponse } from "next/server";
import { getTrendingSolanaPools } from "@/lib/coingecko";
import {
  computeExecutionRisk,
  computeTailRiskAssessment,
} from "@/lib/risk-engine";
import type { ScannerPoolItem, ScannerResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_DURATIONS = new Set(["5m", "1h", "6h", "24h"]);

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawDuration = searchParams.get("duration") ?? "24h";
    const duration = (
      ALLOWED_DURATIONS.has(rawDuration) ? rawDuration : "24h"
    ) as "5m" | "1h" | "6h" | "24h";

    const tradeSizeUsd = Math.min(
      Math.max(Number(searchParams.get("tradeSizeUsd") ?? "10000") || 10000, 100),
      5_000_000
    );
    const maxSlippagePct = Math.min(
      Math.max(Number(searchParams.get("maxSlippagePct") ?? "2") || 2, 0.3),
      25
    );

    const { pools, tier, cacheHit } = await getTrendingSolanaPools(duration, 1);

    // Group trending pools by base token mint so multi-pool depth is aggregated when present
    const poolsByBaseMint = new Map<string, typeof pools>();
    for (const pool of pools) {
      const key = pool.baseToken.mint;
      const existing = poolsByBaseMint.get(key) ?? [];
      existing.push(pool);
      poolsByBaseMint.set(key, existing);
    }

    const seenMints = new Set<string>();
    const items: ScannerPoolItem[] = [];

    for (const pool of pools) {
      const mint = pool.baseToken.mint;
      if (seenMints.has(mint)) continue;
      seenMints.add(mint);

      const tokenPools = poolsByBaseMint.get(mint) ?? [pool];
      const execution = computeExecutionRisk(
        tokenPools,
        tradeSizeUsd,
        maxSlippagePct
      );
      const assessment = computeTailRiskAssessment(
        execution,
        null,
        maxSlippagePct
      );

      items.push({
        pool,
        execution,
        assessment,
      });
    }

    const payload: ScannerResponse = {
      dataSourceTier: tier,
      fetchedAt: new Date().toISOString(),
      duration,
      tradeSizeUsd,
      maxSlippagePct,
      items,
      cacheHit,
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load Solana scanner data";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
