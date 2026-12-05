import { NextRequest, NextResponse } from "next/server";
import {
  getMultiTokenInfo,
  getPoolOhlcv,
  getSolBenchmarkOhlcv,
  getTokenPools,
  SOL_MINT,
} from "@/lib/coingecko";
import { getJupiterSellQuoteComparison } from "@/lib/jupiter";
import {
  computeExecutionRisk,
  computeTailRiskAssessment,
  computeTokenTailStats,
} from "@/lib/risk-engine";
import { isValidSolanaAddress } from "@/lib/solana";
import type { TokenAuditResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ mint: string }> }
) {
  try {
    const { mint: rawMint } = await context.params;
    const mint = decodeURIComponent(rawMint).trim();

    if (!isValidSolanaAddress(mint)) {
      return NextResponse.json(
        { error: "Invalid Solana SPL token mint address." },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const tradeSizeUsd = Math.min(
      Math.max(Number(searchParams.get("tradeSizeUsd") ?? "10000") || 10000, 100),
      5_000_000
    );
    const maxSlippagePct = Math.min(
      Math.max(Number(searchParams.get("maxSlippagePct") ?? "2") || 2, 0.3),
      25
    );

    const poolsRes = await getTokenPools(mint, 10);
    const pools = poolsRes.pools;

    const primaryPool =
      [...pools].sort((a, b) => b.reserveUsd - a.reserveUsd)[0] ?? null;

    // Only call getMultiTokenInfo if pool metadata didn't supply token details/price
    const tokenInfoRes = primaryPool
      ? { tokens: {} as Record<string, { symbol?: string; name?: string; decimals?: number; imageUrl?: string | null; priceUsd?: number; fdvUsd?: number | null; marketCapUsd?: number | null }> }
      : await getMultiTokenInfo([mint]);
    const tokenInfo = tokenInfoRes.tokens[mint];

    if (pools.length === 0 && !tokenInfo) {
      return NextResponse.json(
        {
          error:
            "No active Solana DEX pools found on CoinGecko for this token mint.",
        },
        { status: 404 }
      );
    }

    const solBench = await getSolBenchmarkOhlcv(168).catch(() => ({
      candles: [],
      poolAddress: null,
      tier: poolsRes.tier,
    }));

    const primaryToken =
      primaryPool?.baseToken.mint === mint
        ? primaryPool.baseToken
        : primaryPool?.quoteToken.mint === mint
          ? primaryPool.quoteToken
          : null;

    const token = {
      mint,
      symbol:
        tokenInfo?.symbol ||
        primaryToken?.symbol ||
        `${mint.slice(0, 4)}...${mint.slice(-4)}`,
      name: tokenInfo?.name || primaryToken?.name || "Solana Token",
      decimals: tokenInfo?.decimals ?? primaryToken?.decimals ?? 6,
      imageUrl: tokenInfo?.imageUrl ?? primaryToken?.imageUrl ?? null,
      coingeckoCoinId: primaryToken?.coingeckoCoinId ?? null,
    };

    const spotPriceUsd =
      tokenInfo?.priceUsd && tokenInfo.priceUsd > 0
        ? tokenInfo.priceUsd
        : primaryPool
          ? primaryPool.baseToken.mint === mint
            ? primaryPool.basePriceUsd
            : primaryPool.quotePriceUsd
          : 0;

    // Fetch 7-day hourly OHLCV candles for the exact target mint from primary pool + Jupiter quote
    const ohlcvTokenSide =
      primaryPool?.quoteToken.mint === mint ? "quote" : "base";
    const ohlcvPromise = primaryPool
      ? getPoolOhlcv(
          primaryPool.poolAddress,
          "hour",
          1,
          168,
          ohlcvTokenSide
        ).catch(() => ({
          candles: [],
          tier: poolsRes.tier,
          cacheHit: false,
        }))
      : Promise.resolve({ candles: [], tier: poolsRes.tier, cacheHit: false });

    const jupiterPromise =
      spotPriceUsd > 0
        ? getJupiterSellQuoteComparison({
            tokenMint: mint,
            tokenDecimals: token.decimals,
            tokenSpotPriceUsd: spotPriceUsd,
            tradeSizeUsd,
            slippageBps: Math.round(maxSlippagePct * 100),
          })
        : Promise.resolve({
            available: false,
            inputMint: mint,
            outputMint: SOL_MINT,
            tradeSizeUsd,
            quotedPriceImpactPct: null,
            expectedOutUsd: null,
            coingeckoSpotMidUsd: null,
            spotVsRouteDiffPct: null,
            routeLabels: [],
            error: "Spot price unavailable",
          });

    const [ohlcvRes, jupiter] = await Promise.all([
      ohlcvPromise,
      jupiterPromise,
    ]);

    const execution = computeExecutionRisk(pools, tradeSizeUsd, maxSlippagePct);
    const tailStats = computeTokenTailStats(
      ohlcvRes.candles,
      mint === SOL_MINT ? ohlcvRes.candles : solBench.candles,
      8760,
      "1h"
    );
    const assessment = computeTailRiskAssessment(
      execution,
      tailStats,
      maxSlippagePct
    );

    const origin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
      new URL(request.url).origin;
    const blinkUrl = `${origin}/api/actions/guard?mint=${encodeURIComponent(mint)}&maxSlippagePct=${maxSlippagePct}`;

    const payload: TokenAuditResponse = {
      dataSourceTier: poolsRes.tier,
      fetchedAt: new Date().toISOString(),
      token,
      spotPriceUsd,
      fdvUsd: tokenInfo?.fdvUsd ?? primaryPool?.fdvUsd ?? null,
      marketCapUsd: tokenInfo?.marketCapUsd ?? primaryPool?.marketCapUsd ?? null,
      priceChange24hPct: primaryPool?.priceChange24hPct ?? 0,
      tradeSizeUsd,
      maxSlippagePct,
      pools,
      ohlcv: ohlcvRes.candles,
      execution,
      tailStats,
      assessment,
      jupiter,
      blinkUrl,
      mathAudit: {
        slippageFormula:
          "slippage(Q) = (Q / (0.5 * sum(TVL_k) + Q) + 0.0025) * 100%",
        varFormula:
          "Historical VaR_alpha = max(0, -Percentile(r_t, 1 - alpha)) * 100%",
        cvarFormula:
          "Historical CVaR_alpha = -Mean(r_t | r_t <= -VaR_alpha) * 100% (>= VaR)",
        maxSafeSizeFormula:
          "Q_max = (0.5 * TVL) * p / (1 - p), where p = max(0, maxSlippagePct/100 - 0.0025)",
        primaryPoolAddress: primaryPool?.poolAddress ?? null,
        solBenchmarkPoolAddress: solBench.poolAddress,
        candleCount: ohlcvRes.candles.length,
        observedPoolCount: pools.length,
      },
    };

    return NextResponse.json(payload);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to audit Solana token";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
