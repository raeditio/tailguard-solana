import { describe, expect, it } from "vitest";
import {
  alignOhlcvReturns,
  computeExecutionRisk,
  computeLogReturns,
  computePortfolioRisk,
  computeTailRiskAssessment,
  computeTokenTailStats,
} from "@/lib/risk-engine";
import type { OhlcvCandle, PoolSnapshot } from "@/lib/types";

function makeCandlesFromCloses(
  closes: number[],
  startTs = 1_700_000_000,
  stepSec = 3600
): OhlcvCandle[] {
  return closes.map((close, idx) => ({
    timestamp: startTs + idx * stepSec,
    open: close,
    high: close * 1.01,
    low: close * 0.99,
    close,
    volume: 1000,
  }));
}

function makeCandlesFromLogReturns(
  returns: number[],
  initialPrice = 100,
  startTs = 1_700_000_000,
  stepSec = 3600
): OhlcvCandle[] {
  const closes = [initialPrice];
  let price = initialPrice;
  for (const r of returns) {
    price = price * Math.exp(r);
    closes.push(price);
  }
  return makeCandlesFromCloses(closes, startTs, stepSec);
}

function makePool(overrides: Partial<PoolSnapshot> = {}): PoolSnapshot {
  return {
    poolAddress: "Pool111111111111111111111111111111111111111",
    name: "TEST / SOL",
    dexId: "raydium",
    dexName: "Raydium",
    baseToken: {
      mint: "Mint111111111111111111111111111111111111111",
      symbol: "TEST",
      name: "Test Token",
      decimals: 6,
    },
    quoteToken: {
      mint: "So11111111111111111111111111111111111111112",
      symbol: "SOL",
      name: "Wrapped SOL",
      decimals: 9,
    },
    basePriceUsd: 1,
    quotePriceUsd: 150,
    reserveUsd: 1_000_000,
    fdvUsd: 10_000_000,
    marketCapUsd: 10_000_000,
    volume24hUsd: 500_000,
    volume1hUsd: 25_000,
    priceChange24hPct: 2.5,
    priceChange1hPct: 0.4,
    buys24h: 600,
    sells24h: 400,
    buyers24h: 250,
    sellers24h: 200,
    poolCreatedAt: "2024-01-01T00:00:00Z",
    poolAgeDays: 240,
    ...overrides,
  };
}

function assertAllNumbersFinite(value: unknown, path = "root"): void {
  if (typeof value === "number") {
    expect(Number.isFinite(value), `Expected finite number at ${path}, got ${value}`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertAllNumbersFinite(item, `${path}[${index}]`)
    );
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      assertAllNumbersFinite(nested, `${path}.${key}`);
    }
  }
}

describe("TailGuard deterministic quantitative risk engine", () => {
  it("1. computeLogReturns sorts ascending, deduplicates timestamps, ignores non-positive closes", () => {
    const candles: OhlcvCandle[] = [
      { timestamp: 300, open: 110, high: 125, low: 110, close: 121, volume: 10 },
      { timestamp: 100, open: 100, high: 105, low: 95, close: 100, volume: 10 },
      { timestamp: 150, open: 100, high: 100, low: 0, close: 0, volume: 10 },
      { timestamp: 180, open: 100, high: 100, low: -5, close: -5, volume: 10 },
      { timestamp: 200, open: 100, high: 105, low: 99, close: 105, volume: 10 },
      // Duplicate timestamp 200 overrides earlier close with 110
      { timestamp: 200, open: 100, high: 112, low: 99, close: 110, volume: 12 },
    ];

    const { timestamps, returns } = computeLogReturns(candles);
    expect(timestamps).toEqual([200, 300]);
    expect(returns).toHaveLength(2);
    expect(returns[0]).toBeCloseTo(Math.log(110 / 100), 12);
    expect(returns[1]).toBeCloseTo(Math.log(121 / 110), 12);
  });

  it("2. alignOhlcvReturns intersects return timestamps and returns empty when <2 overlaps", () => {
    const baseTs = 1_700_000_000;
    const seriesA = makeCandlesFromCloses([10, 11, 12, 13, 14], baseTs, 3600);
    // Series B starts 1 hour later and extends 1 hour past A
    const seriesB = makeCandlesFromCloses(
      [20, 22, 21, 25, 26],
      baseTs + 3600,
      3600
    );

    const aligned = alignOhlcvReturns({ A: seriesA, B: seriesB });
    // A returns at t+1, t+2, t+3, t+4; B returns at t+2, t+3, t+4, t+5 -> intersect: t+2, t+3, t+4
    expect(aligned.mints).toEqual(["A", "B"]);
    expect(aligned.timestamps).toEqual([
      baseTs + 2 * 3600,
      baseTs + 3 * 3600,
      baseTs + 4 * 3600,
    ]);
    expect(aligned.returnsByMint.A).toHaveLength(3);
    expect(aligned.returnsByMint.B).toHaveLength(3);

    // Non-overlapping series should return empty timestamps and return arrays
    const seriesC = makeCandlesFromCloses([5, 6, 7], baseTs + 100 * 3600, 3600);
    const disjoint = alignOhlcvReturns({ A: seriesA, C: seriesC });
    expect(disjoint.timestamps).toEqual([]);
    expect(disjoint.returnsByMint.A).toEqual([]);
    expect(disjoint.returnsByMint.C).toEqual([]);
  });

  it("3. computeTokenTailStats returns null when fewer than 5 valid log returns exist", () => {
    const shortCandles = makeCandlesFromCloses([10, 11, 12, 11, 10]); // 4 returns
    expect(computeTokenTailStats(shortCandles)).toBeNull();
    expect(computeTokenTailStats([])).toBeNull();
  });

  it("4. computeTokenTailStats computes exact historical VaR/CVaR and guarantees CVaR >= VaR >= 0", () => {
    const returns = [
      -0.1,
      -0.08,
      -0.06,
      -0.05,
      -0.04,
      ...Array<number>(95).fill(0.002),
    ];
    const candles = makeCandlesFromLogReturns(returns);
    const stats = computeTokenTailStats(candles, undefined, 8760, "1h");

    expect(stats).not.toBeNull();
    expect(stats!.sampleCount).toBe(100);
    expect(stats!.intervalLabel).toBe("1h");
    expect(stats!.var95Pct).toBeCloseTo(4.0, 6);
    expect(stats!.cvar95Pct).toBeCloseTo(6.6, 6);
    expect(stats!.var99Pct).toBeCloseTo(10.0, 6);
    expect(stats!.cvar99Pct).toBeCloseTo(10.0, 6);

    expect(stats!.cvar95Pct).toBeGreaterThanOrEqual(stats!.var95Pct);
    expect(stats!.cvar99Pct).toBeGreaterThanOrEqual(stats!.var99Pct);
    expect(stats!.var99Pct).toBeGreaterThanOrEqual(stats!.var95Pct);
    expect(stats!.cvar99Pct).toBeGreaterThanOrEqual(stats!.cvar95Pct);
    expect(stats!.var95Pct).toBeGreaterThanOrEqual(0);
    expect(stats!.annualizedVolatilityPct).toBeGreaterThan(0);
  });

  it("5. computeTokenTailStats tracks exact max drawdown peak/trough timestamps and handles monotonic uptrends", () => {
    const closes = [100, 150, 120, 90, 130, 160, 140];
    const candles = makeCandlesFromCloses(closes, 1000, 100);
    const stats = computeTokenTailStats(candles);

    expect(stats).not.toBeNull();
    expect(stats!.maxDrawdownPct).toBeCloseTo(40, 8);
    expect(stats!.maxDrawdownPeakTs).toBe(1100);
    expect(stats!.maxDrawdownTroughTs).toBe(1300);

    // Monotonic uptrend -> 0 drawdown, null peak/trough timestamps, null Sortino (no downside)
    const upCandles = makeCandlesFromCloses([10, 11, 12, 13, 14, 15, 16]);
    const upStats = computeTokenTailStats(upCandles);
    expect(upStats).not.toBeNull();
    expect(upStats!.maxDrawdownPct).toBe(0);
    expect(upStats!.maxDrawdownPeakTs).toBeNull();
    expect(upStats!.maxDrawdownTroughTs).toBeNull();
    expect(upStats!.sortinoRatio).toBeNull();
    expect(upStats!.var95Pct).toBe(0);
    expect(upStats!.cvar95Pct).toBe(0);
  });

  it("6. computeTokenTailStats computes exact SOL beta and correlation (positive, negative, and degenerate)", () => {
    const solReturns = [
      0.02, -0.03, 0.015, -0.01, 0.04, -0.025, 0.01, -0.02, 0.03, -0.015,
    ];
    const solCandles = makeCandlesFromLogReturns(solReturns);
    const highBetaCandles = makeCandlesFromLogReturns(
      solReturns.map((r) => 2 * r)
    );
    const inverseCandles = makeCandlesFromLogReturns(
      solReturns.map((r) => -1.5 * r)
    );

    const highBetaStats = computeTokenTailStats(highBetaCandles, solCandles);
    expect(highBetaStats).not.toBeNull();
    expect(highBetaStats!.betaToSol).toBeCloseTo(2.0, 8);
    expect(highBetaStats!.correlationToSol).toBeCloseTo(1.0, 8);

    const inverseStats = computeTokenTailStats(inverseCandles, solCandles);
    expect(inverseStats).not.toBeNull();
    expect(inverseStats!.betaToSol).toBeCloseTo(-1.5, 8);
    expect(inverseStats!.correlationToSol).toBeCloseTo(-1.0, 8);

    // Zero-variance SOL benchmark yields null beta & correlation
    const flatSol = makeCandlesFromCloses(Array<number>(12).fill(150));
    const flatBenchStats = computeTokenTailStats(highBetaCandles, flatSol);
    expect(flatBenchStats!.betaToSol).toBeNull();
    expect(flatBenchStats!.correlationToSol).toBeNull();
  });

  it("7. computeTokenTailStats detects fat tails (positive excess kurtosis) and negative skew", () => {
    // 48 mild alternating returns + 2 large negative crashes => heavy left tail & high excess kurtosis
    const mild = Array.from({ length: 48 }, (_, i) =>
      i % 2 === 0 ? 0.005 : -0.004
    );
    const fatTailReturns = [...mild, -0.18, -0.22];
    const candles = makeCandlesFromLogReturns(fatTailReturns);
    const stats = computeTokenTailStats(candles);

    expect(stats).not.toBeNull();
    expect(stats!.excessKurtosis).not.toBeNull();
    expect(stats!.excessKurtosis!).toBeGreaterThan(5);
    expect(stats!.skewness).not.toBeNull();
    expect(stats!.skewness!).toBeLessThan(-1);
    expect(stats!.sortinoRatio).not.toBeNull();
  });

  it("8. computeExecutionRisk follows AMM formula and maxSafePositionUsd is its exact algebraic inverse", () => {
    const pools = [makePool({ reserveUsd: 1_000_000 })];
    const tradeUsd = 10_000;
    const maxSlip = 2;

    const exec = computeExecutionRisk(pools, tradeUsd, maxSlip);
    const expectedSlip = (10_000 / (500_000 + 10_000) + 0.0025) * 100;
    expect(exec.estimatedSlippagePct).toBeCloseTo(expectedSlip, 10);

    // Plugging maxSafePositionUsd back into the model must reproduce maxSlippagePct exactly
    expect(exec.maxSafePositionUsd).toBeGreaterThan(0);
    const check = computeExecutionRisk(pools, exec.maxSafePositionUsd, maxSlip);
    expect(check.estimatedSlippagePct).toBeCloseTo(maxSlip, 8);

    // Zero trade size with positive liquidity has 0% slippage
    const zeroTrade = computeExecutionRisk(pools, 0, maxSlip);
    expect(zeroTrade.estimatedSlippagePct).toBe(0);

    // Guard <= 0.25% base fee yields maxSafePositionUsd = 0
    const tightGuard = computeExecutionRisk(pools, tradeUsd, 0.25);
    expect(tightGuard.maxSafePositionUsd).toBe(0);
  });

  it("9. computeExecutionRisk handles zero/missing liquidity without NaN or Infinity", () => {
    const emptyExec = computeExecutionRisk([], 5000, 2);
    expect(emptyExec.totalLiquidityUsd).toBe(0);
    expect(emptyExec.estimatedSlippagePct).toBe(100);
    expect(emptyExec.maxSafePositionUsd).toBe(0);
    expect(emptyExec.effectivePoolCount).toBe(0);
    expect(emptyExec.topPoolSharePct).toBe(0);
    expect(emptyExec.fdvToLiquidityRatio).toBeNull();
    expect(emptyExec.daysToExitAt10PctVol).toBeNull();
    expect(emptyExec.slippageCurve.every((pt) => pt.verdict === "BLOCK")).toBe(
      true
    );
    assertAllNumbersFinite(emptyExec);
  });

  it("10. computeExecutionRisk aggregates multi-pool metrics and builds sorted slippageCurve", () => {
    const poolA = makePool({
      poolAddress: "PoolA",
      reserveUsd: 600_000,
      fdvUsd: 24_000_000,
      volume24hUsd: 300_000,
      buys24h: 300,
      sells24h: 100,
      poolAgeDays: 120,
    });
    const poolB = makePool({
      poolAddress: "PoolB",
      reserveUsd: 600_000,
      fdvUsd: 24_000_000,
      volume24hUsd: 200_000,
      buys24h: 100,
      sells24h: 300,
      poolAgeDays: 45,
    });

    const exec = computeExecutionRisk([poolA, poolB], 17_500, 2);
    expect(exec.totalLiquidityUsd).toBe(1_200_000);
    expect(exec.topPoolSharePct).toBeCloseTo(50, 8);
    expect(exec.effectivePoolCount).toBeCloseTo(2, 8);
    expect(exec.volume24hUsd).toBe(500_000);
    expect(exec.volumeToLiquidityRatio).toBeCloseTo(500_000 / 1_200_000, 8);
    expect(exec.fdvToLiquidityRatio).toBeCloseTo(20, 8);
    expect(exec.orderFlowImbalance).toBeCloseTo(0, 8); // 400 buys, 400 sells
    expect(exec.daysToExitAt10PctVol).toBeCloseTo(17_500 / 50_000, 8);

    // Slippage curve includes standard 7 sizes + custom 17500, strictly sorted ascending
    expect(exec.slippageCurve).toHaveLength(8);
    expect(exec.slippageCurve.map((p) => p.tradeUsd)).toContain(17_500);
    for (let i = 1; i < exec.slippageCurve.length; i++) {
      expect(exec.slippageCurve[i].tradeUsd).toBeGreaterThan(
        exec.slippageCurve[i - 1].tradeUsd
      );
      expect(exec.slippageCurve[i].estimatedSlippagePct).toBeGreaterThanOrEqual(
        exec.slippageCurve[i - 1].estimatedSlippagePct
      );
    }
  });

  it("11. computeTailRiskAssessment enforces weighted sub-scores, grades, and PASS/CAUTION/BLOCK gates", () => {
    const calmCandles = makeCandlesFromLogReturns(
      Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? 0.003 : -0.0025))
    );
    const calmStats = computeTokenTailStats(calmCandles);

    // Healthy deep liquidity token -> PASS & Grade A
    const deepPools = [
      makePool({
        poolAddress: "Deep1",
        reserveUsd: 2_000_000,
        fdvUsd: 8_000_000,
        volume24hUsd: 1_000_000,
        buys24h: 600,
        sells24h: 400,
        poolAgeDays: 300,
      }),
      makePool({
        poolAddress: "Deep2",
        reserveUsd: 2_000_000,
        fdvUsd: 8_000_000,
        volume24hUsd: 1_000_000,
        buys24h: 600,
        sells24h: 400,
        poolAgeDays: 250,
      }),
    ];
    const passExec = computeExecutionRisk(deepPools, 10_000, 2);
    const passAssess = computeTailRiskAssessment(passExec, calmStats, 2);
    expect(passAssess.verdict).toBe("PASS");
    expect(passAssess.grade).toBe("A");
    expect(passAssess.overallScore).toBeLessThan(25);
    expect(passAssess.reasons.length).toBeGreaterThan(0);

    // Exact weighted average verification
    const expectedWeighted =
      0.3 * passAssess.subScores.liquidityAndSlippage +
      0.25 * passAssess.subScores.tailVolatilityAndKurtosis +
      0.2 * passAssess.subScores.fdvAndConcentration +
      0.15 * passAssess.subScores.orderFlowAndMomentum +
      0.1 * passAssess.subScores.poolMaturity;
    expect(passAssess.overallScore).toBeCloseTo(expectedWeighted, 10);

    // Slippage slightly above 2% guard (2.21%) -> CAUTION
    const cautionExec = computeExecutionRisk(
      [makePool({ reserveUsd: 1_000_000, fdvUsd: 5_000_000 })],
      10_000,
      2
    );
    const cautionAssess = computeTailRiskAssessment(cautionExec, calmStats, 2);
    expect(cautionAssess.verdict).toBe("CAUTION");
    expect(cautionAssess.reasons.some((r) => r.includes("exceeds 2.00% guard"))).toBe(
      true
    );

    // Slippage > 2x guard (5.01% > 4%) -> BLOCK
    const highSlipExec = computeExecutionRisk(
      [makePool({ reserveUsd: 1_000_000 })],
      25_000,
      2
    );
    const highSlipAssess = computeTailRiskAssessment(highSlipExec, calmStats, 2);
    expect(highSlipAssess.verdict).toBe("BLOCK");

    // Liquidity < $25,000 floor -> BLOCK even with relaxed slippage guard
    const microPoolExec = computeExecutionRisk(
      [makePool({ reserveUsd: 15_000, fdvUsd: 2_000_000 })],
      500,
      20
    );
    const microPoolAssess = computeTailRiskAssessment(
      microPoolExec,
      calmStats,
      20
    );
    expect(microPoolAssess.verdict).toBe("BLOCK");
    expect(microPoolAssess.reasons.some((r) => r.includes("$25,000"))).toBe(
      true
    );
  });

  it("12. computePortfolioRisk single-asset portfolio satisfies exact mathematical identities", () => {
    const solReturns = [
      0.01, -0.02, 0.015, -0.01, 0.025, -0.03, 0.005, -0.015, 0.02, -0.01,
      0.012, -0.018, 0.008, -0.005, 0.019, -0.022, 0.011, -0.009, 0.014, -0.016,
    ];
    const tokReturns = solReturns.map((r, i) => 1.3 * r + (i % 2 === 0 ? 0.002 : -0.002));
    const solOhlcv = makeCandlesFromLogReturns(solReturns);
    const tokOhlcv = makeCandlesFromLogReturns(tokReturns);

    const report = computePortfolioRisk({
      positions: [
        {
          mint: "MintSolo",
          symbol: "SOLO",
          name: "Solo Token",
          uiAmount: 10_000,
          priceUsd: 2,
          pools: [makePool({ reserveUsd: 2_000_000 })],
          ohlcv: tokOhlcv,
          primaryPoolAddress: "PoolSolo",
        },
      ],
      solOhlcv,
      maxSlippagePct: 2,
    });

    const soloPos = report.positions[0];
    expect(report.totalGrossValueUsd).toBe(20_000);
    expect(report.hhi).toBeCloseTo(1, 10);
    expect(report.effectiveNumBets).toBeCloseTo(1, 10);
    expect(report.diversificationRatio).toBeCloseTo(1, 10);
    expect(soloPos.riskContributionPct).toBeCloseTo(100, 8);
    expect(report.portfolioVolatilityPct).toBeCloseTo(
      soloPos.annualizedVolatilityPct!,
      8
    );
    expect(report.undiversifiedVolatilityPct).toBeCloseTo(
      report.portfolioVolatilityPct!,
      8
    );
    expect(report.portfolioVar95Pct).toBeCloseTo(soloPos.var95Pct!, 8);
    expect(report.portfolioCvar95Pct).toBeCloseTo(soloPos.cvar95Pct!, 8);
    expect(report.portfolioVar95Usd).toBeCloseTo(
      report.totalGrossValueUsd * (report.portfolioVar95Pct! / 100),
      8
    );
    expect(report.correlationMatrix.matrix).toEqual([[1]]);
    assertAllNumbersFinite(report);
  });

  it("13. computePortfolioRisk multi-asset diversification, correlation symmetry, and Euler risk contributions", () => {
    const n = 40;
    const solReturns = Array.from(
      { length: n },
      (_, i) => Math.sin(i * 0.7) * 0.02
    );
    const returnsA = Array.from(
      { length: n },
      (_, i) => Math.sin(i * 0.7) * 0.03 + Math.cos(i * 1.1) * 0.025
    );
    const returnsB = Array.from(
      { length: n },
      (_, i) => Math.sin(i * 0.7) * 0.015 - Math.cos(i * 1.1) * 0.025
    );

    const report = computePortfolioRisk({
      positions: [
        {
          mint: "MintA",
          symbol: "TOKA",
          name: "Token A",
          uiAmount: 50_000,
          priceUsd: 1,
          pools: [makePool({ reserveUsd: 3_000_000 })],
          ohlcv: makeCandlesFromLogReturns(returnsA),
          primaryPoolAddress: "PoolA",
        },
        {
          mint: "MintB",
          symbol: "TOKB",
          name: "Token B",
          uiAmount: 50_000,
          priceUsd: 1,
          pools: [makePool({ reserveUsd: 3_000_000 })],
          ohlcv: makeCandlesFromLogReturns(returnsB),
          primaryPoolAddress: "PoolB",
        },
      ],
      solOhlcv: makeCandlesFromLogReturns(solReturns),
      maxSlippagePct: 2,
    });

    // Equal weights => HHI = 0.5, effective bets = 2
    expect(report.hhi).toBeCloseTo(0.5, 8);
    expect(report.effectiveNumBets).toBeCloseTo(2, 8);

    // Imperfectly correlated assets strictly diversify risk
    expect(report.diversificationRatio).not.toBeNull();
    expect(report.diversificationRatio!).toBeGreaterThan(1.05);
    expect(report.portfolioVolatilityPct!).toBeLessThan(
      report.undiversifiedVolatilityPct!
    );

    // Correlation matrix properties: symmetric, 1 on diagonal, in [-1, 1]
    const mat = report.correlationMatrix.matrix;
    expect(mat).toHaveLength(2);
    expect(mat[0][0]).toBe(1);
    expect(mat[1][1]).toBe(1);
    expect(mat[0][1]).toBeCloseTo(mat[1][0], 10);
    expect(mat[0][1]).toBeGreaterThanOrEqual(-1);
    expect(mat[0][1]).toBeLessThanOrEqual(1);

    // Euler component risk contributions sum to 100%
    const totalRiskContrib = report.positions.reduce(
      (sum, p) => sum + (p.riskContributionPct ?? 0),
      0
    );
    expect(totalRiskContrib).toBeCloseTo(100, 6);

    // Historical portfolio CVaR >= VaR >= 0
    expect(report.portfolioCvar95Pct!).toBeGreaterThanOrEqual(
      report.portfolioVar95Pct!
    );
    expect(report.portfolioCvar99Pct!).toBeGreaterThanOrEqual(
      report.portfolioVar99Pct!
    );
    expect(report.portfolioCvar99Pct!).toBeGreaterThanOrEqual(
      report.portfolioCvar95Pct!
    );
    assertAllNumbersFinite(report);
  });

  it("14. computePortfolioRisk produces 3 monotonic SOL stress scenarios with panic liquidity crunch", () => {
    const solReturns = [
      0.02, -0.025, 0.018, -0.012, 0.03, -0.022, 0.015, -0.028, 0.01, -0.019,
    ];
    const solOhlcv = makeCandlesFromLogReturns(solReturns);
    const highBetaOhlcv = makeCandlesFromLogReturns(
      solReturns.map((r) => 1.5 * r)
    );

    const report = computePortfolioRisk({
      positions: [
        {
          mint: "MintMeme",
          symbol: "MEME",
          name: "High Beta Meme",
          uiAmount: 100_000,
          priceUsd: 1,
          pools: [makePool({ reserveUsd: 1_000_000 })],
          ohlcv: highBetaOhlcv,
          primaryPoolAddress: "PoolMeme",
        },
      ],
      solOhlcv,
      maxSlippagePct: 2,
    });

    expect(report.stressScenarios).toHaveLength(3);
    const [s15, s30, s50] = report.stressScenarios;
    expect(s15.name).toBe("SOL -15% Pullback");
    expect(s15.solShockPct).toBe(-15);
    expect(s30.name).toBe("SOL -30% Flash Crash");
    expect(s30.solShockPct).toBe(-30);
    expect(s50.name).toBe("SOL -50% Tail Event");
    expect(s50.solShockPct).toBe(-50);

    // Monotonic stressed losses as SOL crash deepens
    expect(s50.totalStressedLossUsd).toBeGreaterThan(s30.totalStressedLossUsd);
    expect(s30.totalStressedLossUsd).toBeGreaterThan(s15.totalStressedLossUsd);
    expect(s15.totalStressedLossUsd).toBeGreaterThan(0);

    // Panic liquidity crunch increases exit haircut rate (haircut / post-shock gross) at -30% (1.5x) and -50% (2.25x)
    const postGross15 =
      report.totalGrossValueUsd - s15.projectedMarkToMarketLossUsd;
    const postGross30 =
      report.totalGrossValueUsd - s30.projectedMarkToMarketLossUsd;
    const postGross50 =
      report.totalGrossValueUsd - s50.projectedMarkToMarketLossUsd;

    const rate15 = s15.projectedPanicExitHaircutUsd / postGross15;
    const rate30 = s30.projectedPanicExitHaircutUsd / postGross30;
    const rate50 = s50.projectedPanicExitHaircutUsd / postGross50;

    expect(rate30).toBeCloseTo(rate15 * 1.5, 6);
    expect(rate50).toBeCloseTo(rate15 * 2.25, 6);

    // Exact accounting conservation across every scenario
    for (const sc of report.stressScenarios) {
      expect(sc.postShockNetValueUsd + sc.totalStressedLossUsd).toBeCloseTo(
        report.totalGrossValueUsd,
        6
      );
    }
  });

  it("15. computePortfolioRisk handles empty portfolios, partial missing OHLCV, and malformed numbers safely", () => {
    // Empty portfolio
    const empty = computePortfolioRisk({
      positions: [],
      solOhlcv: [],
    });
    expect(empty.totalGrossValueUsd).toBe(0);
    expect(empty.hhi).toBe(0);
    expect(empty.effectiveNumBets).toBe(0);
    expect(empty.portfolioVolatilityPct).toBeNull();
    expect(empty.stressScenarios).toHaveLength(3);
    assertAllNumbersFinite(empty);

    // Partial OHLCV + malformed pool/price values never emit NaN or Infinity
    const validReturns = [0.01, -0.02, 0.015, -0.01, 0.02, -0.015, 0.005];
    const partial = computePortfolioRisk({
      positions: [
        {
          mint: "MintCovered",
          symbol: "COV",
          name: "Covered",
          uiAmount: 1000,
          priceUsd: 10,
          pools: [makePool({ reserveUsd: 500_000 })],
          ohlcv: makeCandlesFromLogReturns(validReturns),
          primaryPoolAddress: "PoolCov",
        },
        {
          mint: "MintNoCandles",
          symbol: "NEW",
          name: "Brand New",
          uiAmount: 1000,
          priceUsd: 5,
          pools: [makePool({ reserveUsd: 0, volume24hUsd: Number.NaN })],
          ohlcv: [],
          primaryPoolAddress: null,
        },
        {
          mint: "MintNaN",
          symbol: "BAD",
          name: "Malformed",
          uiAmount: Number.NaN,
          priceUsd: Number.POSITIVE_INFINITY,
          pools: [],
          ohlcv: [],
          primaryPoolAddress: null,
        },
      ],
      solOhlcv: makeCandlesFromLogReturns(validReturns),
      maxSlippagePct: 2,
    });

    expect(partial.totalGrossValueUsd).toBe(15_000);
    expect(partial.warnings.some((w) => w.includes("lacks OHLCV history"))).toBe(
      true
    );
    expect(partial.overallVerdict).toBe("BLOCK");
    assertAllNumbersFinite(partial);
  });
});
