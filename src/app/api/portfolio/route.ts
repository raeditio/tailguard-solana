import { NextRequest, NextResponse } from "next/server";
import {
  getMultiTokenInfo,
  getPoolOhlcv,
  getSolBenchmarkOhlcv,
  getTokenPools,
  SOL_MINT,
} from "@/lib/coingecko";
import { computePortfolioRisk } from "@/lib/risk-engine";
import {
  fetchSolanaWalletHoldings,
  isValidSolanaAddress,
} from "@/lib/solana";
import type {
  OhlcvCandle,
  PoolSnapshot,
  PortfolioRiskResponse,
  WalletHoldingInput,
} from "@/lib/types";

export const dynamic = "force-dynamic";

interface PortfolioRequestBody {
  walletAddress?: string;
  customHoldings?: WalletHoldingInput[];
  maxSlippagePct?: number;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as PortfolioRequestBody;
    const maxSlippagePct = Math.min(
      Math.max(Number(body.maxSlippagePct ?? 2) || 2, 0.3),
      25
    );

    let holdings: WalletHoldingInput[] = [];
    let source: "wallet" | "custom" = "custom";
    let walletAddress: string | null = null;
    const warnings: string[] = [];

    if (body.walletAddress && body.walletAddress.trim().length > 0) {
      const addr = body.walletAddress.trim();
      if (!isValidSolanaAddress(addr)) {
        return NextResponse.json(
          { error: "Invalid Solana wallet address." },
          { status: 400 }
        );
      }
      source = "wallet";
      walletAddress = addr;
      const scanned = await fetchSolanaWalletHoldings(addr);
      holdings = scanned.holdings;
      if (holdings.length === 0) {
        return NextResponse.json(
          {
            error:
              "No non-zero SOL or SPL token balances found in this Solana wallet.",
          },
          { status: 404 }
        );
      }
    } else if (
      Array.isArray(body.customHoldings) &&
      body.customHoldings.length > 0
    ) {
      holdings = body.customHoldings.filter(
        (h) =>
          h &&
          typeof h.mint === "string" &&
          isValidSolanaAddress(h.mint.trim()) &&
          Number(h.uiAmount) > 0
      );
      if (holdings.length === 0) {
        return NextResponse.json(
          { error: "Provide at least one valid Solana token mint and amount." },
          { status: 400 }
        );
      }
    } else {
      return NextResponse.json(
        { error: "Provide either a walletAddress or customHoldings." },
        { status: 400 }
      );
    }

    // Deduplicate holdings by mint
    const mergedMap = new Map<string, WalletHoldingInput>();
    for (const h of holdings) {
      const mint = h.mint.trim();
      const prev = mergedMap.get(mint);
      if (prev) {
        prev.uiAmount += Number(h.uiAmount);
      } else {
        mergedMap.set(mint, { ...h, mint, uiAmount: Number(h.uiAmount) });
      }
    }
    const deduped = Array.from(mergedMap.values()).slice(0, 30);

    const tokenInfoRes = await getMultiTokenInfo(deduped.map((h) => h.mint));
    const solBench = await getSolBenchmarkOhlcv(168).catch(() => ({
      candles: [] as OhlcvCandle[],
      poolAddress: null,
      tier: tokenInfoRes.tier,
    }));

    // Rank holdings by gross USD value and evaluate top 8 positions in full depth to respect API RPM
    const valued = deduped
      .map((h) => {
        const info = tokenInfoRes.tokens[h.mint];
        const priceUsd = info?.priceUsd ?? 0;
        const grossUsd = priceUsd * h.uiAmount;
        return { holding: h, info, priceUsd, grossUsd };
      })
      .filter((x) => x.priceUsd > 0 && x.grossUsd >= 1)
      .sort((a, b) => b.grossUsd - a.grossUsd);

    if (valued.length === 0) {
      return NextResponse.json(
        {
          error:
            "None of the holdings in this wallet have active USD pricing on CoinGecko Onchain pools (minimum $1 position).",
        },
        { status: 404 }
      );
    }

    if (valued.length > 8) {
      warnings.push(
        `Analyzed top 8 holdings by USD value out of ${valued.length} priced tokens to maintain sub-second latency and API rate-limit discipline.`
      );
    }

    const topHoldings = valued.slice(0, 8);

    // Hydrate DEX pools + hourly OHLCV for each top holding (respecting rate limits with gentle concurrency)
    const enriched: Array<{
      mint: string;
      symbol: string;
      name: string;
      imageUrl?: string | null;
      uiAmount: number;
      priceUsd: number;
      pools: PoolSnapshot[];
      ohlcv: OhlcvCandle[];
      primaryPoolAddress: string | null;
    }> = [];

    for (const item of topHoldings) {
      const mint = item.holding.mint;
      let pools: PoolSnapshot[] = [];
      let ohlcv: OhlcvCandle[] = [];
      let primaryPoolAddress: string | null = item.info?.topPoolAddress ?? null;

      // Reuse batch CoinGecko multi-token reserve & topPoolAddress to stay fast and rate-limit friendly
      if (item.info && item.info.totalReserveUsd > 0 && primaryPoolAddress) {
        pools = [
          {
            poolAddress: primaryPoolAddress,
            name: `${item.info.symbol} / Primary Pool`,
            dexId: "solana-dex",
            dexName: "Solana DEX (Aggregated)",
            baseToken: {
              mint,
              symbol: item.info.symbol,
              name: item.info.name,
              decimals: item.info.decimals,
              imageUrl: item.info.imageUrl,
            },
            quoteToken: {
              mint: SOL_MINT,
              symbol: "SOL",
              name: "Wrapped SOL",
              decimals: 9,
            },
            basePriceUsd: item.priceUsd,
            quotePriceUsd: 0,
            reserveUsd: item.info.totalReserveUsd,
            fdvUsd: item.info.fdvUsd,
            marketCapUsd: item.info.marketCapUsd,
            volume24hUsd: item.info.volume24hUsd,
            volume1hUsd: item.info.volume24hUsd / 24,
            priceChange24hPct: 0,
            priceChange1hPct: 0,
            buys24h: 0,
            sells24h: 0,
            buyers24h: 0,
            sellers24h: 0,
            poolCreatedAt: null,
            poolAgeDays: null,
          },
        ];
      } else {
        try {
          const poolRes = await getTokenPools(mint, 6);
          pools = poolRes.pools;
          if (pools.length > 0) {
            primaryPoolAddress = pools[0].poolAddress;
          }
        } catch {
          warnings.push(
            `Could not fetch full pool breakdown for ${item.info?.symbol || mint.slice(0, 6)}; fell back to token reserve summary.`
          );
        }
      }

      if (mint === SOL_MINT && solBench.candles.length > 0) {
        ohlcv = solBench.candles;
        primaryPoolAddress = primaryPoolAddress ?? solBench.poolAddress;
      } else if (primaryPoolAddress) {
        try {
          const ohlcvRes = await getPoolOhlcv(
            primaryPoolAddress,
            "hour",
            1,
            168,
            mint
          );
          ohlcv = ohlcvRes.candles;
        } catch {
          warnings.push(
            `Historical OHLCV unavailable for ${item.info?.symbol || mint.slice(0, 6)}; excluded from correlation matrix.`
          );
        }
      }

      enriched.push({
        mint,
        symbol:
          item.info?.symbol ||
          item.holding.symbol ||
          `${mint.slice(0, 4)}...${mint.slice(-4)}`,
        name: item.info?.name || item.holding.name || "Solana Token",
        imageUrl: item.info?.imageUrl ?? null,
        uiAmount: item.holding.uiAmount,
        priceUsd: item.priceUsd,
        pools,
        ohlcv,
        primaryPoolAddress,
      });
    }

    const computed = computePortfolioRisk({
      positions: enriched,
      solOhlcv: solBench.candles,
      maxSlippagePct,
    });

    const response: PortfolioRiskResponse = {
      dataSourceTier: tokenInfoRes.tier,
      fetchedAt: new Date().toISOString(),
      source,
      walletAddress,
      ...computed,
      warnings: [...warnings, ...computed.warnings],
    };

    return NextResponse.json(response);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to analyze Solana portfolio";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
