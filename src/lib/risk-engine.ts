import type {
  ExecutionRiskMetrics,
  ExecutionSlippagePoint,
  OhlcvCandle,
  PoolSnapshot,
  PortfolioPositionReport,
  PortfolioRiskResponse,
  RiskVerdict,
  StressScenarioResult,
  TailRiskAssessment,
  TailRiskSubScores,
  TailStatsMetrics,
} from "@/lib/types";

const DEFAULT_PERIODS_PER_YEAR = 8760; // Hourly candles (365 * 24)
const DEFAULT_INTERVAL_LABEL = "1h";
const DEFAULT_MAX_SLIPPAGE_PCT = 2;
const BASE_AMM_FEE_FRACTION = 0.0025; // 25 bps
const MAX_ACTIVE_SLIPPAGE_PCT = 99.9;
const STANDARD_SLIPPAGE_CURVE_SIZES = [
  1000, 5000, 10000, 25000, 50000, 100000, 250000,
];
const MIN_TAIL_RETURN_SAMPLES = 5;

export interface PortfolioPositionInput {
  mint: string;
  symbol: string;
  name: string;
  imageUrl?: string | null;
  uiAmount: number;
  priceUsd: number;
  pools: PoolSnapshot[];
  ohlcv: OhlcvCandle[];
  primaryPoolAddress: string | null;
}

export interface PortfolioRiskInput {
  positions: PortfolioPositionInput[];
  solOhlcv: OhlcvCandle[];
  maxSlippagePct?: number;
}

export type PortfolioRiskComputation = Omit<
  PortfolioRiskResponse,
  "dataSourceTier" | "fetchedAt" | "source" | "walletAddress"
>;

function sanitizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function finiteOr(value: number, fallback = 0): number {
  return Number.isFinite(value) ? sanitizeZero(value) : fallback;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return sanitizeZero(min);
  if (value > max) return sanitizeZero(max);
  return sanitizeZero(value);
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
  }
  return finiteOr(sum / values.length, 0);
}

function sampleVariance(values: number[], avg?: number): number {
  const n = values.length;
  if (n < 2) return 0;
  const m = avg ?? mean(values);
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const diff = values[i] - m;
    sumSq += diff * diff;
  }
  return Math.max(0, finiteOr(sumSq / (n - 1), 0));
}

function sampleCovariance(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const mx = mean(xs.slice(0, n));
  const my = mean(ys.slice(0, n));
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += (xs[i] - mx) * (ys[i] - my);
  }
  return finiteOr(sum / (n - 1), 0);
}

function normalizePositiveCandles(ohlcv: OhlcvCandle[]): OhlcvCandle[] {
  if (!Array.isArray(ohlcv) || ohlcv.length === 0) return [];
  const valid = ohlcv.filter(
    (c) =>
      c != null &&
      Number.isFinite(c.timestamp) &&
      Number.isFinite(c.close) &&
      c.close > 0
  );
  if (valid.length === 0) return [];

  const sorted = [...valid].sort((a, b) => a.timestamp - b.timestamp);
  const deduped: OhlcvCandle[] = [];
  for (const candle of sorted) {
    if (
      deduped.length > 0 &&
      deduped[deduped.length - 1].timestamp === candle.timestamp
    ) {
      deduped[deduped.length - 1] = candle;
    } else {
      deduped.push(candle);
    }
  }
  return deduped;
}

/**
 * Computes empirical historical Value-at-Risk (VaR) and Conditional Value-at-Risk (CVaR / Expected Shortfall)
 * from a return series as positive percentage loss magnitudes.
 *
 * Uses sorted ascending order statistics with k = max(1, ceil(alpha * n)):
 *   VaR_alpha  = clamp(-r_(k) * 100, 0, 100)
 *   CVaR_alpha = clamp(-mean(r_(1)..r_(k)) * 100, 0, 100)
 *
 * Because r_(1) <= ... <= r_(k) and k_99 <= k_95, this mathematically guarantees:
 *   cvar99Pct >= cvar95Pct >= 0
 *   var99Pct  >= var95Pct  >= 0
 *   cvar95Pct >= var95Pct  >= 0
 *   cvar99Pct >= var99Pct  >= 0
 */
function computeHistoricalVarCvar(returns: number[]): {
  var95Pct: number;
  var99Pct: number;
  cvar95Pct: number;
  cvar99Pct: number;
} {
  const n = returns.length;
  if (n === 0) {
    return { var95Pct: 0, var99Pct: 0, cvar95Pct: 0, cvar99Pct: 0 };
  }

  const sorted = [...returns].sort((a, b) => a - b);

  const k95 = Math.max(1, Math.ceil(0.05 * n));
  const k99 = Math.max(1, Math.ceil(0.01 * n));

  const var95Pct = clamp(-sorted[k95 - 1] * 100, 0, 100);
  const cvar95Pct = clamp(-mean(sorted.slice(0, k95)) * 100, 0, 100);

  const var99Pct = clamp(-sorted[k99 - 1] * 100, 0, 100);
  const cvar99Pct = clamp(-mean(sorted.slice(0, k99)) * 100, 0, 100);

  return {
    var95Pct,
    var99Pct,
    cvar95Pct: Math.max(cvar95Pct, var95Pct),
    cvar99Pct: Math.max(cvar99Pct, var99Pct),
  };
}

/**
 * Estimates constant-product multi-pool AMM execution slippage in percent.
 *
 * Formula (for totalLiquidityUsd > 0 and tradeUsd > 0):
 *   slippagePct(q) = min(99.9, (q / (0.5 * totalLiquidityUsd + q) + 0.0025) * 100)
 *
 * Edge cases:
 *   - totalLiquidityUsd <= 0 => 100%
 *   - totalLiquidityUsd > 0 and tradeUsd <= 0 => 0%
 */
function estimateAmmSlippagePct(
  tradeUsd: number,
  totalLiquidityUsd: number
): number {
  const safeTvl = finiteOr(totalLiquidityUsd, 0);
  if (safeTvl <= 0) return 100;

  const q = Math.max(0, finiteOr(tradeUsd, 0));
  if (q <= 0) return 0;

  const rEff = safeTvl * 0.5;
  const impactFraction = q / (rEff + q);
  return clamp((impactFraction + BASE_AMM_FEE_FRACTION) * 100, 0, MAX_ACTIVE_SLIPPAGE_PCT);
}

function classifySlippageVerdict(
  slippagePct: number,
  maxSlippagePct: number
): RiskVerdict {
  if (slippagePct <= maxSlippagePct) return "PASS";
  if (slippagePct <= maxSlippagePct * 2) return "CAUTION";
  return "BLOCK";
}

function scoreToGrade(score: number): "A" | "B" | "C" | "D" | "F" {
  if (score < 25) return "A";
  if (score < 45) return "B";
  if (score < 65) return "C";
  if (score < 80) return "D";
  return "F";
}

/**
 * Computes ascending log returns ln(C_t / C_{t-1}) from OHLCV candles,
 * ignoring non-positive closes and sorting ascending by timestamp.
 */
export function computeLogReturns(ohlcvAsc: OhlcvCandle[]): {
  timestamps: number[];
  returns: number[];
} {
  const candles = normalizePositiveCandles(ohlcvAsc);
  if (candles.length < 2) {
    return { timestamps: [], returns: [] };
  }

  const timestamps: number[] = [];
  const returns: number[] = [];

  for (let i = 1; i < candles.length; i++) {
    const ratio = candles[i].close / candles[i - 1].close;
    const logRet = Math.log(ratio);
    if (Number.isFinite(logRet)) {
      timestamps.push(candles[i].timestamp);
      returns.push(sanitizeZero(logRet));
    }
  }

  return { timestamps, returns };
}

/**
 * Aligns multiple token OHLCV series on intersecting return timestamps so
 * covariance and correlation matrices are computed over identical time periods.
 * Returns empty timestamps and return arrays if fewer than 2 aligned returns exist.
 */
export function alignOhlcvReturns(seriesByMint: Record<string, OhlcvCandle[]>): {
  timestamps: number[];
  mints: string[];
  returnsByMint: Record<string, number[]>;
} {
  const mints = Object.keys(seriesByMint);
  if (mints.length === 0) {
    return { timestamps: [], mints: [], returnsByMint: {} };
  }

  const mapsByMint: Record<string, Map<number, number>> = {};
  const orderedTimestampsByMint: Record<string, number[]> = {};

  for (const mint of mints) {
    const { timestamps, returns } = computeLogReturns(seriesByMint[mint] ?? []);
    const map = new Map<number, number>();
    for (let i = 0; i < timestamps.length; i++) {
      map.set(timestamps[i], returns[i]);
    }
    mapsByMint[mint] = map;
    orderedTimestampsByMint[mint] = timestamps;
  }

  const firstMint = mints[0];
  const commonTimestamps = orderedTimestampsByMint[firstMint].filter((ts) => {
    for (let i = 1; i < mints.length; i++) {
      if (!mapsByMint[mints[i]].has(ts)) return false;
    }
    return true;
  });

  if (commonTimestamps.length < 2) {
    const emptyReturns: Record<string, number[]> = {};
    for (const mint of mints) {
      emptyReturns[mint] = [];
    }
    return {
      timestamps: [],
      mints,
      returnsByMint: emptyReturns,
    };
  }

  const returnsByMint: Record<string, number[]> = {};
  for (const mint of mints) {
    const map = mapsByMint[mint];
    returnsByMint[mint] = commonTimestamps.map((ts) => map.get(ts) ?? 0);
  }

  return {
    timestamps: commonTimestamps,
    mints,
    returnsByMint,
  };
}

/**
 * Computes empirical tail-risk statistics (volatility, historical VaR/CVaR,
 * max drawdown, SOL beta/correlation, Sortino ratio, skewness, excess kurtosis).
 * Returns null if fewer than 5 valid log returns exist.
 */
export function computeTokenTailStats(
  ohlcvAsc: OhlcvCandle[],
  solBenchmarkOhlcv?: OhlcvCandle[],
  periodsPerYear = DEFAULT_PERIODS_PER_YEAR,
  intervalLabel = DEFAULT_INTERVAL_LABEL
): TailStatsMetrics | null {
  const candles = normalizePositiveCandles(ohlcvAsc);
  const { returns } = computeLogReturns(candles);
  const n = returns.length;
  if (n < MIN_TAIL_RETURN_SAMPLES) {
    return null;
  }

  const safePeriodsPerYear =
    Number.isFinite(periodsPerYear) && periodsPerYear > 0
      ? periodsPerYear
      : DEFAULT_PERIODS_PER_YEAR;

  const avg = mean(returns);
  const variance = sampleVariance(returns, avg);
  const std = Math.sqrt(variance);
  const annualizedVolatilityPct = finiteOr(
    std * Math.sqrt(safePeriodsPerYear) * 100,
    0
  );

  const { var95Pct, var99Pct, cvar95Pct, cvar99Pct } =
    computeHistoricalVarCvar(returns);

  // Peak-to-trough maximum drawdown on close prices
  let runningPeak = candles[0].close;
  let runningPeakTs = candles[0].timestamp;
  let maxDrawdownFrac = 0;
  let maxDrawdownPeakTs: number | null = null;
  let maxDrawdownTroughTs: number | null = null;

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    if (c.close > runningPeak) {
      runningPeak = c.close;
      runningPeakTs = c.timestamp;
    } else if (runningPeak > 0) {
      const dd = (runningPeak - c.close) / runningPeak;
      if (dd > maxDrawdownFrac) {
        maxDrawdownFrac = dd;
        maxDrawdownPeakTs = runningPeakTs;
        maxDrawdownTroughTs = c.timestamp;
      }
    }
  }
  const maxDrawdownPct = clamp(maxDrawdownFrac * 100, 0, 100);

  // Beta and Pearson correlation against SOL benchmark on aligned periods
  let betaToSol: number | null = null;
  let correlationToSol: number | null = null;
  if (Array.isArray(solBenchmarkOhlcv) && solBenchmarkOhlcv.length >= 2) {
    const aligned = alignOhlcvReturns({
      token: candles,
      sol: solBenchmarkOhlcv,
    });
    if (aligned.timestamps.length >= MIN_TAIL_RETURN_SAMPLES) {
      const rTok = aligned.returnsByMint.token;
      const rSol = aligned.returnsByMint.sol;
      const varSol = sampleVariance(rSol);
      if (varSol > 1e-18) {
        const cov = sampleCovariance(rTok, rSol);
        betaToSol = finiteOr(cov / varSol, 0);
        const varTok = sampleVariance(rTok);
        if (varTok > 1e-18) {
          correlationToSol = clamp(cov / Math.sqrt(varTok * varSol), -1, 1);
        }
      }
    }
  }

  // Sortino ratio vs 0% MAR
  let downsideSumSq = 0;
  for (let i = 0; i < n; i++) {
    if (returns[i] < 0) {
      downsideSumSq += returns[i] * returns[i];
    }
  }
  const downsideDev = Math.sqrt(downsideSumSq / n);
  let sortinoRatio: number | null = null;
  if (downsideDev > 1e-15) {
    const annualizedMean = avg * safePeriodsPerYear;
    const annualizedDownsideDev = downsideDev * Math.sqrt(safePeriodsPerYear);
    sortinoRatio = finiteOr(annualizedMean / annualizedDownsideDev, 0);
  }

  // Adjusted Fisher-Pearson sample skewness and Fisher's excess kurtosis
  let skewness: number | null = null;
  let excessKurtosis: number | null = null;
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (let i = 0; i < n; i++) {
    const d = returns[i] - avg;
    const d2 = d * d;
    m2 += d2;
    m3 += d2 * d;
    m4 += d2 * d2;
  }
  m2 /= n;
  m3 /= n;
  m4 /= n;

  if (m2 > 1e-18) {
    const g1 = m3 / Math.pow(m2, 1.5);
    const rawSkew = (Math.sqrt(n * (n - 1)) / (n - 2)) * g1;
    if (Number.isFinite(rawSkew)) {
      skewness = sanitizeZero(rawSkew);
    }

    const g2 = m4 / (m2 * m2) - 3;
    const rawExcessKurt =
      ((n - 1) / ((n - 2) * (n - 3))) * ((n + 1) * g2 + 6);
    if (Number.isFinite(rawExcessKurt)) {
      excessKurtosis = sanitizeZero(rawExcessKurt);
    }
  }

  return {
    sampleCount: n,
    intervalLabel,
    annualizedVolatilityPct,
    var95Pct,
    var99Pct,
    cvar95Pct,
    cvar99Pct,
    maxDrawdownPct,
    maxDrawdownPeakTs,
    maxDrawdownTroughTs,
    betaToSol,
    correlationToSol,
    sortinoRatio,
    skewness,
    excessKurtosis,
  };
}

/**
 * Computes multi-pool DEX execution & liquidity risk using an optimal
 * constant-product AMM exit impact model:
 *   R_eff = 0.5 * sum(reserveUsd_k)
 *   slippagePct(q) = min(99.9, (q / (R_eff + q) + 0.0025) * 100)  for q > 0
 *   maxSafePositionUsd = R_eff * p / (1 - p), where p = maxSlippagePct / 100 - 0.0025
 */
export function computeExecutionRisk(
  pools: PoolSnapshot[],
  tradeUsd: number,
  maxSlippagePct = DEFAULT_MAX_SLIPPAGE_PCT
): ExecutionRiskMetrics {
  const safeTradeUsd = Math.max(0, finiteOr(tradeUsd, 0));
  const safeMaxSlippagePct = Math.max(
    0,
    finiteOr(maxSlippagePct, DEFAULT_MAX_SLIPPAGE_PCT)
  );
  const safePools = Array.isArray(pools) ? pools : [];

  const activePools = safePools
    .filter((p) => p != null && Number.isFinite(p.reserveUsd) && p.reserveUsd > 0)
    .sort((a, b) => b.reserveUsd - a.reserveUsd);

  const totalLiquidityUsd = activePools.reduce(
    (sum, p) => sum + p.reserveUsd,
    0
  );

  let topPoolSharePct = 0;
  let effectivePoolCount = 0;
  if (totalLiquidityUsd > 0 && activePools.length > 0) {
    topPoolSharePct = clamp(
      (activePools[0].reserveUsd / totalLiquidityUsd) * 100,
      0,
      100
    );
    let sumSharesSq = 0;
    for (const p of activePools) {
      const share = p.reserveUsd / totalLiquidityUsd;
      sumSharesSq += share * share;
    }
    effectivePoolCount = sumSharesSq > 0 ? finiteOr(1 / sumSharesSq, 0) : 0;
  }

  let volume24hUsd = 0;
  let buys24h = 0;
  let sells24h = 0;
  for (const p of safePools) {
    if (!p) continue;
    if (Number.isFinite(p.volume24hUsd) && p.volume24hUsd > 0) {
      volume24hUsd += p.volume24hUsd;
    }
    if (Number.isFinite(p.buys24h) && p.buys24h > 0) {
      buys24h += p.buys24h;
    }
    if (Number.isFinite(p.sells24h) && p.sells24h > 0) {
      sells24h += p.sells24h;
    }
  }

  const volumeToLiquidityRatio =
    totalLiquidityUsd > 0 ? finiteOr(volume24hUsd / totalLiquidityUsd, 0) : 0;

  const primaryFdvSource =
    activePools.find(
      (p) => p.fdvUsd !== null && Number.isFinite(p.fdvUsd) && p.fdvUsd > 0
    ) ??
    safePools.find(
      (p) => p != null && p.fdvUsd !== null && Number.isFinite(p.fdvUsd) && p.fdvUsd > 0
    );

  const fdvToLiquidityRatio =
    primaryFdvSource &&
    primaryFdvSource.fdvUsd !== null &&
    totalLiquidityUsd > 0
      ? finiteOr(primaryFdvSource.fdvUsd / totalLiquidityUsd, 0)
      : null;

  const totalTx = buys24h + sells24h;
  const orderFlowImbalance =
    totalTx > 0 ? clamp((buys24h - sells24h) / totalTx, -1, 1) : 0;

  const agePool =
    activePools.find(
      (p) =>
        p.poolAgeDays !== null &&
        Number.isFinite(p.poolAgeDays) &&
        p.poolAgeDays >= 0
    ) ??
    safePools.find(
      (p) =>
        p != null &&
        p.poolAgeDays !== null &&
        Number.isFinite(p.poolAgeDays) &&
        p.poolAgeDays >= 0
    );
  const newestPrimaryPoolAgeDays =
    agePool && agePool.poolAgeDays !== null
      ? Math.max(0, finiteOr(agePool.poolAgeDays, 0))
      : null;

  const estimatedSlippagePct = estimateAmmSlippagePct(
    safeTradeUsd,
    totalLiquidityUsd
  );

  let maxSafePositionUsd = 0;
  if (
    totalLiquidityUsd > 0 &&
    safeMaxSlippagePct > BASE_AMM_FEE_FRACTION * 100
  ) {
    const rEff = totalLiquidityUsd * 0.5;
    const maxImpactFraction = Math.min(
      MAX_ACTIVE_SLIPPAGE_PCT / 100 - BASE_AMM_FEE_FRACTION,
      safeMaxSlippagePct / 100 - BASE_AMM_FEE_FRACTION
    );
    if (maxImpactFraction > 0 && maxImpactFraction < 1) {
      maxSafePositionUsd = finiteOr(
        (rEff * maxImpactFraction) / (1 - maxImpactFraction),
        0
      );
    }
  }

  const daysToExitAt10PctVol =
    volume24hUsd > 0 ? finiteOr(safeTradeUsd / (0.1 * volume24hUsd), 0) : null;

  const curveSizeSet = new Set<number>(STANDARD_SLIPPAGE_CURVE_SIZES);
  if (safeTradeUsd > 0) {
    curveSizeSet.add(safeTradeUsd);
  }
  const curveSizes = Array.from(curveSizeSet).sort((a, b) => a - b);

  const slippageCurve: ExecutionSlippagePoint[] = curveSizes.map((size) => {
    const slipPct = estimateAmmSlippagePct(size, totalLiquidityUsd);
    const impactUsd = finiteOr(size * (slipPct / 100), 0);
    const netUsd = Math.max(0, finiteOr(size - impactUsd, 0));
    return {
      tradeUsd: size,
      estimatedSlippagePct: slipPct,
      effectivePriceImpactUsd: impactUsd,
      netProceedsUsd: netUsd,
      verdict: classifySlippageVerdict(slipPct, safeMaxSlippagePct),
    };
  });

  return {
    totalLiquidityUsd,
    effectivePoolCount,
    topPoolSharePct,
    volume24hUsd,
    volumeToLiquidityRatio,
    fdvToLiquidityRatio,
    orderFlowImbalance,
    buys24h,
    sells24h,
    newestPrimaryPoolAgeDays,
    estimatedSlippagePct,
    maxSafePositionUsd,
    daysToExitAt10PctVol,
    slippageCurve,
  };
}

/**
 * Computes a transparent 0..100 TailGuard risk assessment (higher = riskier)
 * combining 5 weighted pillars and deterministic Risk Gate rules.
 */
export function computeTailRiskAssessment(
  execution: ExecutionRiskMetrics,
  tailStats: TailStatsMetrics | null,
  maxSlippagePct = DEFAULT_MAX_SLIPPAGE_PCT
): TailRiskAssessment {
  const safeMaxSlip = Math.max(
    0.01,
    finiteOr(maxSlippagePct, DEFAULT_MAX_SLIPPAGE_PCT)
  );

  // 1. Liquidity & Slippage (30%)
  const slipRatio = execution.estimatedSlippagePct / safeMaxSlip;
  let slipRisk: number;
  if (slipRatio <= 1) {
    slipRisk = slipRatio * 40;
  } else if (slipRatio <= 2) {
    slipRisk = 40 + (slipRatio - 1) * 45;
  } else {
    slipRisk = 85 + (slipRatio - 2) * 15;
  }
  slipRisk = clamp(slipRisk, 0, 100);

  const tvlRisk =
    execution.totalLiquidityUsd <= 0
      ? 100
      : clamp(((7 - Math.log10(Math.max(1, execution.totalLiquidityUsd))) / 3) * 100, 0, 100);

  const exitTimeRisk =
    execution.daysToExitAt10PctVol === null
      ? 90
      : clamp(execution.daysToExitAt10PctVol * 25, 0, 100);

  const liquidityAndSlippage = clamp(
    0.55 * slipRisk + 0.3 * tvlRisk + 0.15 * exitTimeRisk,
    0,
    100
  );

  // 2. Tail Volatility & Kurtosis (25%)
  let tailVolatilityAndKurtosis = 60; // Conservative uncertainty penalty when OHLCV unavailable
  if (tailStats !== null) {
    const volRisk = clamp((tailStats.annualizedVolatilityPct / 250) * 100, 0, 100);
    const cvarRisk = clamp((tailStats.cvar95Pct / 15) * 100, 0, 100);
    const ddRisk = clamp((tailStats.maxDrawdownPct / 70) * 100, 0, 100);
    const kurt = tailStats.excessKurtosis ?? 0;
    const skew = tailStats.skewness ?? 0;
    const kurtRisk = clamp(
      (Math.max(0, kurt) / 12) * 80 +
        (skew < 0 ? Math.min(20, Math.abs(skew) * 10) : 0),
      0,
      100
    );

    tailVolatilityAndKurtosis = clamp(
      0.35 * volRisk + 0.3 * cvarRisk + 0.2 * ddRisk + 0.15 * kurtRisk,
      0,
      100
    );
  }

  // 3. FDV & Concentration (20%)
  const fdvRisk =
    execution.fdvToLiquidityRatio === null
      ? 50
      : execution.fdvToLiquidityRatio <= 2
        ? 0
        : clamp(
            (Math.log10(execution.fdvToLiquidityRatio / 2) / Math.log10(50)) *
              100,
            0,
            100
          );

  const concRisk =
    execution.effectivePoolCount <= 0
      ? 100
      : clamp(
          clamp(((execution.topPoolSharePct - 20) / 80) * 65, 0, 65) +
            (execution.effectivePoolCount < 1.2 &&
            execution.totalLiquidityUsd < 250000
              ? 25
              : 0),
          0,
          100
        );

  const fdvAndConcentration = clamp(0.55 * fdvRisk + 0.45 * concRisk, 0, 100);

  // 4. Order Flow & Momentum (15%)
  const totalTx = execution.buys24h + execution.sells24h;
  let ofiRisk: number;
  if (totalTx === 0) {
    ofiRisk = 75;
  } else if (execution.orderFlowImbalance < 0) {
    ofiRisk = clamp(25 + Math.abs(execution.orderFlowImbalance) * 75, 0, 100);
  } else if (execution.orderFlowImbalance > 0.7) {
    ofiRisk = clamp(25 + (execution.orderFlowImbalance - 0.7) * 120, 0, 100);
  } else {
    ofiRisk = clamp(25 - execution.orderFlowImbalance * 20, 10, 25);
  }

  const vtl = execution.volumeToLiquidityRatio;
  let vtlRisk: number;
  if (vtl <= 0.01) {
    vtlRisk = 85;
  } else if (vtl < 0.2) {
    vtlRisk = 85 - ((vtl - 0.01) / 0.19) * 65;
  } else if (vtl <= 3) {
    vtlRisk = 15;
  } else {
    vtlRisk = clamp(15 + (vtl - 3) * 10, 15, 90);
  }

  const orderFlowAndMomentum = clamp(0.6 * ofiRisk + 0.4 * vtlRisk, 0, 100);

  // 5. Pool Maturity (10%)
  let poolMaturity = 50;
  if (execution.newestPrimaryPoolAgeDays !== null) {
    const age = execution.newestPrimaryPoolAgeDays;
    if (age < 1) {
      poolMaturity = 100;
    } else if (age < 7) {
      poolMaturity = 95 - ((age - 1) / 6) * 20;
    } else if (age < 30) {
      poolMaturity = 75 - ((age - 7) / 23) * 30;
    } else if (age < 180) {
      poolMaturity = 45 - ((age - 30) / 150) * 30;
    } else {
      poolMaturity = clamp(15 - ((age - 180) / 365) * 15, 0, 15);
    }
  }

  const subScores: TailRiskSubScores = {
    liquidityAndSlippage,
    tailVolatilityAndKurtosis,
    fdvAndConcentration,
    orderFlowAndMomentum,
    poolMaturity,
  };

  const overallScore = clamp(
    0.3 * liquidityAndSlippage +
      0.25 * tailVolatilityAndKurtosis +
      0.2 * fdvAndConcentration +
      0.15 * orderFlowAndMomentum +
      0.1 * poolMaturity,
    0,
    100
  );

  const grade = scoreToGrade(overallScore);

  let verdict: RiskVerdict = "PASS";
  if (
    execution.estimatedSlippagePct > safeMaxSlip * 2 ||
    execution.totalLiquidityUsd < 25000 ||
    overallScore >= 75
  ) {
    verdict = "BLOCK";
  } else if (
    execution.estimatedSlippagePct > safeMaxSlip ||
    overallScore >= 50
  ) {
    verdict = "CAUTION";
  }

  const reasons: string[] = [];

  if (execution.estimatedSlippagePct > safeMaxSlip * 2) {
    reasons.push(
      `Exit slippage ${execution.estimatedSlippagePct.toFixed(2)}% exceeds 2x guard (${(safeMaxSlip * 2).toFixed(2)}%)`
    );
  } else if (execution.estimatedSlippagePct > safeMaxSlip) {
    reasons.push(
      `Exit slippage ${execution.estimatedSlippagePct.toFixed(2)}% exceeds ${safeMaxSlip.toFixed(2)}% guard`
    );
  } else {
    reasons.push(
      `Estimated exit slippage ${execution.estimatedSlippagePct.toFixed(2)}% is within ${safeMaxSlip.toFixed(2)}% guard`
    );
  }

  if (execution.totalLiquidityUsd < 25000) {
    reasons.push(
      `Aggregate DEX liquidity $${Math.round(execution.totalLiquidityUsd).toLocaleString("en-US")} is below $25,000 minimum floor`
    );
  } else if (execution.totalLiquidityUsd < 100000) {
    reasons.push(
      `Thin DEX liquidity ($${Math.round(execution.totalLiquidityUsd).toLocaleString("en-US")}) caps safe exit size at $${Math.round(execution.maxSafePositionUsd).toLocaleString("en-US")}`
    );
  }

  if (
    execution.fdvToLiquidityRatio !== null &&
    execution.fdvToLiquidityRatio >= 25
  ) {
    reasons.push(
      `FDV/Liquidity ratio ${execution.fdvToLiquidityRatio.toFixed(1)}x signals thin float`
    );
  }

  if (tailStats === null) {
    reasons.push(
      "Insufficient OHLCV history (<5 return periods) for empirical VaR/CVaR estimation"
    );
  } else {
    if (tailStats.cvar95Pct >= 6) {
      reasons.push(
        `Heavy downside tail with 95% CVaR of ${tailStats.cvar95Pct.toFixed(2)}% and ${tailStats.maxDrawdownPct.toFixed(1)}% max drawdown`
      );
    }
    if (tailStats.excessKurtosis !== null && tailStats.excessKurtosis >= 5) {
      reasons.push(
        `Fat-tailed return distribution (excess kurtosis ${tailStats.excessKurtosis.toFixed(1)}) signals jump risk`
      );
    }
    if (tailStats.annualizedVolatilityPct >= 150) {
      reasons.push(
        `Extreme annualized volatility at ${tailStats.annualizedVolatilityPct.toFixed(0)}%`
      );
    }
  }

  if (execution.orderFlowImbalance <= -0.25) {
    reasons.push(
      `Sell-dominated 24h order flow (imbalance ${(execution.orderFlowImbalance * 100).toFixed(0)}%)`
    );
  } else if (execution.orderFlowImbalance >= 0.8 && totalTx > 0) {
    reasons.push(
      `One-sided buy flow (${(execution.orderFlowImbalance * 100).toFixed(0)}%) warrants wash/honeypot caution`
    );
  }

  if (
    execution.newestPrimaryPoolAgeDays !== null &&
    execution.newestPrimaryPoolAgeDays < 7
  ) {
    reasons.push(
      `Young primary pool (${execution.newestPrimaryPoolAgeDays.toFixed(1)} days old) carries early-launch risk`
    );
  }

  if (
    execution.daysToExitAt10PctVol !== null &&
    execution.daysToExitAt10PctVol > 1
  ) {
    reasons.push(
      `Position requires ${execution.daysToExitAt10PctVol.toFixed(1)} days to unwind at 10% of 24h volume`
    );
  }

  return {
    overallScore,
    grade,
    verdict,
    reasons,
    subScores,
  };
}

/**
 * Computes multi-asset portfolio risk: liquidation haircuts, concentration (HHI & effective bets),
 * aligned covariance/correlation matrices, diversification ratio, component risk contributions,
 * historical portfolio VaR/CVaR, weighted SOL beta, and 3 SOL crash stress scenarios.
 */
export function computePortfolioRisk(
  input: PortfolioRiskInput
): PortfolioRiskComputation {
  const safeMaxSlip = Math.max(
    0.01,
    finiteOr(input.maxSlippagePct ?? DEFAULT_MAX_SLIPPAGE_PCT, DEFAULT_MAX_SLIPPAGE_PCT)
  );
  const rawPositions = Array.isArray(input.positions) ? input.positions : [];
  const solOhlcv = Array.isArray(input.solOhlcv) ? input.solOhlcv : [];

  const prepared = rawPositions.map((pos) => {
    const uiAmount = Math.max(0, finiteOr(pos.uiAmount, 0));
    const priceUsd = Math.max(0, finiteOr(pos.priceUsd, 0));
    const grossValueUsd = finiteOr(uiAmount * priceUsd, 0);
    return {
      ...pos,
      uiAmount,
      priceUsd,
      grossValueUsd,
    };
  });

  const totalGrossValueUsd = prepared.reduce(
    (sum, p) => sum + p.grossValueUsd,
    0
  );

  // Per-position execution, tail stats, and assessment
  const positionRecords = prepared.map((pos) => {
    const weight =
      totalGrossValueUsd > 0 ? pos.grossValueUsd / totalGrossValueUsd : 0;
    const execution = computeExecutionRisk(
      pos.pools,
      pos.grossValueUsd,
      safeMaxSlip
    );
    const tailStats = computeTokenTailStats(
      pos.ohlcv,
      solOhlcv,
      DEFAULT_PERIODS_PER_YEAR,
      DEFAULT_INTERVAL_LABEL
    );
    const assessment = computeTailRiskAssessment(
      execution,
      tailStats,
      safeMaxSlip
    );
    const estimatedExitSlippagePct =
      pos.grossValueUsd > 0 ? execution.estimatedSlippagePct : 0;
    const exitCostUsd = finiteOr(
      pos.grossValueUsd * (estimatedExitSlippagePct / 100),
      0
    );
    const netLiquidationValueUsd = Math.max(
      0,
      finiteOr(pos.grossValueUsd - exitCostUsd, 0)
    );

    return {
      pos,
      weight,
      execution,
      tailStats,
      assessment,
      estimatedExitSlippagePct,
      exitCostUsd,
      netLiquidationValueUsd,
    };
  });

  const totalExitCostUsd = positionRecords.reduce(
    (sum, r) => sum + r.exitCostUsd,
    0
  );
  const totalNetLiquidationValueUsd = Math.max(
    0,
    finiteOr(totalGrossValueUsd - totalExitCostUsd, 0)
  );
  const weightedExitSlippagePct =
    totalGrossValueUsd > 0
      ? clamp((totalExitCostUsd / totalGrossValueUsd) * 100, 0, 100)
      : 0;

  let hhi = 0;
  for (const r of positionRecords) {
    hhi += r.weight * r.weight;
  }
  hhi = clamp(hhi, 0, 1);
  const effectiveNumBets = hhi > 0 ? finiteOr(1 / hhi, 0) : 0;

  const warnings: string[] = [];

  // Select positions with positive value and sufficient OHLCV returns for covariance/VaR
  const coveredRecords = positionRecords.filter(
    (r) =>
      r.pos.grossValueUsd > 0 &&
      computeLogReturns(r.pos.ohlcv).returns.length >= MIN_TAIL_RETURN_SAMPLES
  );

  // Deduplicate by mint for series alignment (in case of duplicate mint inputs)
  const uniqueCoveredMints: string[] = [];
  const seriesByMint: Record<string, OhlcvCandle[]> = {};
  const symbolByMint: Record<string, string> = {};
  const weightByMint: Record<string, number> = {};

  for (const r of coveredRecords) {
    if (!seriesByMint[r.pos.mint]) {
      uniqueCoveredMints.push(r.pos.mint);
      seriesByMint[r.pos.mint] = r.pos.ohlcv;
      symbolByMint[r.pos.mint] = r.pos.symbol;
      weightByMint[r.pos.mint] = r.weight;
    } else {
      weightByMint[r.pos.mint] += r.weight;
    }
  }

  let portfolioVolatilityPct: number | null = null;
  let undiversifiedVolatilityPct: number | null = null;
  let diversificationRatio: number | null = null;
  let portfolioVar95Pct: number | null = null;
  let portfolioVar99Pct: number | null = null;
  let portfolioCvar95Pct: number | null = null;
  let portfolioCvar99Pct: number | null = null;
  let portfolioVar95Usd: number | null = null;
  let portfolioCvar95Usd: number | null = null;
  const riskContributionByMint = new Map<string, number>();

  let correlationMatrix: {
    symbols: string[];
    mints: string[];
    matrix: number[][];
  } = {
    symbols: [],
    mints: [],
    matrix: [],
  };

  let avgOffDiagCorrelation: number | null = null;

  if (uniqueCoveredMints.length > 0 && totalGrossValueUsd > 0) {
    const aligned = alignOhlcvReturns(seriesByMint);
    const alignedCount = aligned.timestamps.length;

    if (alignedCount >= MIN_TAIL_RETURN_SAMPLES) {
      const m = uniqueCoveredMints.length;
      const sumCoveredWeight = uniqueCoveredMints.reduce(
        (s, mint) => s + (weightByMint[mint] ?? 0),
        0
      );

      if (sumCoveredWeight < 0.999) {
        const uncoveredPct = (1 - sumCoveredWeight) * 100;
        warnings.push(
          `${uncoveredPct.toFixed(1)}% of portfolio value lacks OHLCV history and is excluded from covariance/VaR calculations`
        );
      }

      const normWeights = uniqueCoveredMints.map((mint) =>
        sumCoveredWeight > 0 ? (weightByMint[mint] ?? 0) / sumCoveredWeight : 0
      );

      const returnsList = uniqueCoveredMints.map(
        (mint) => aligned.returnsByMint[mint]
      );

      // Exact sample covariance matrix Sigma and Pearson correlation matrix R
      const covMatrix: number[][] = Array.from({ length: m }, () =>
        Array<number>(m).fill(0)
      );
      const corrMatrix: number[][] = Array.from({ length: m }, () =>
        Array<number>(m).fill(0)
      );

      for (let i = 0; i < m; i++) {
        for (let j = i; j < m; j++) {
          const cov =
            i === j
              ? sampleVariance(returnsList[i])
              : sampleCovariance(returnsList[i], returnsList[j]);
          covMatrix[i][j] = cov;
          covMatrix[j][i] = cov;
        }
      }

      let offDiagSum = 0;
      let offDiagCount = 0;
      for (let i = 0; i < m; i++) {
        for (let j = 0; j < m; j++) {
          if (i === j) {
            corrMatrix[i][j] = 1;
          } else {
            const denom = Math.sqrt(
              Math.max(0, covMatrix[i][i]) * Math.max(0, covMatrix[j][j])
            );
            const corr = denom > 1e-18 ? clamp(covMatrix[i][j] / denom, -1, 1) : 0;
            corrMatrix[i][j] = corr;
            if (j > i) {
              offDiagSum += corr;
              offDiagCount += 1;
            }
          }
        }
      }

      if (offDiagCount > 0) {
        avgOffDiagCorrelation = offDiagSum / offDiagCount;
      }

      correlationMatrix = {
        symbols: uniqueCoveredMints.map((mint) => symbolByMint[mint]),
        mints: [...uniqueCoveredMints],
        matrix: corrMatrix,
      };

      // Marginal risk vector Sigma * w and portfolio variance w^T Sigma w
      const sigmaW = Array<number>(m).fill(0);
      let portPeriodVar = 0;
      for (let i = 0; i < m; i++) {
        let rowDot = 0;
        for (let j = 0; j < m; j++) {
          rowDot += covMatrix[i][j] * normWeights[j];
        }
        sigmaW[i] = rowDot;
        portPeriodVar += normWeights[i] * rowDot;
      }
      portPeriodVar = Math.max(0, finiteOr(portPeriodVar, 0));

      const annualScale = Math.sqrt(DEFAULT_PERIODS_PER_YEAR) * 100;
      portfolioVolatilityPct = finiteOr(Math.sqrt(portPeriodVar) * annualScale, 0);

      let undivVol = 0;
      for (let i = 0; i < m; i++) {
        const assetVolPct = Math.sqrt(Math.max(0, covMatrix[i][i])) * annualScale;
        undivVol += normWeights[i] * assetVolPct;
      }
      undiversifiedVolatilityPct = finiteOr(undivVol, 0);

      if (portfolioVolatilityPct > 1e-12) {
        diversificationRatio = Math.max(
          1,
          finiteOr(undiversifiedVolatilityPct / portfolioVolatilityPct, 1)
        );
      } else {
        diversificationRatio = 1;
      }

      // Component Risk Contribution %: w_i * (Sigma w)_i / (w^T Sigma w) * 100
      for (let i = 0; i < m; i++) {
        const contribPct =
          portPeriodVar > 1e-18
            ? finiteOr(((normWeights[i] * sigmaW[i]) / portPeriodVar) * 100, 0)
            : finiteOr(normWeights[i] * 100, 0);
        riskContributionByMint.set(uniqueCoveredMints[i], contribPct);
      }

      // Historical portfolio return series r_{p,t} = sum_i w_i * r_{i,t}
      const portfolioReturns = new Array<number>(alignedCount);
      for (let t = 0; t < alignedCount; t++) {
        let rPort = 0;
        for (let i = 0; i < m; i++) {
          rPort += normWeights[i] * returnsList[i][t];
        }
        portfolioReturns[t] = finiteOr(rPort, 0);
      }

      const portTail = computeHistoricalVarCvar(portfolioReturns);
      portfolioVar95Pct = portTail.var95Pct;
      portfolioVar99Pct = portTail.var99Pct;
      portfolioCvar95Pct = portTail.cvar95Pct;
      portfolioCvar99Pct = portTail.cvar99Pct;
      portfolioVar95Usd = finiteOr(
        totalGrossValueUsd * (portfolioVar95Pct / 100),
        0
      );
      portfolioCvar95Usd = finiteOr(
        totalGrossValueUsd * (portfolioCvar95Pct / 100),
        0
      );
    } else if (uniqueCoveredMints.length > 0) {
      warnings.push(
        "Insufficient overlapping OHLCV timestamps across portfolio holdings (<5 periods) for covariance and portfolio VaR"
      );
    }
  }

  // Weighted portfolio beta to SOL
  let weightedBetaNumerator = 0;
  let weightedBetaDenominator = 0;
  for (const r of positionRecords) {
    if (r.weight > 0 && r.tailStats && r.tailStats.betaToSol !== null) {
      weightedBetaNumerator += r.weight * r.tailStats.betaToSol;
      weightedBetaDenominator += r.weight;
    }
  }
  const portfolioBetaToSol =
    weightedBetaDenominator > 0
      ? finiteOr(weightedBetaNumerator / weightedBetaDenominator, 0)
      : null;

  // Assemble per-position reports
  const positions: PortfolioPositionReport[] = positionRecords.map((r) => {
    const riskContributionPct = riskContributionByMint.has(r.pos.mint)
      ? (riskContributionByMint.get(r.pos.mint) ?? null)
      : null;
    return {
      mint: r.pos.mint,
      symbol: r.pos.symbol,
      name: r.pos.name,
      imageUrl: r.pos.imageUrl ?? null,
      uiAmount: r.pos.uiAmount,
      priceUsd: r.pos.priceUsd,
      grossValueUsd: r.pos.grossValueUsd,
      weightPct: finiteOr(r.weight * 100, 0),
      totalLiquidityUsd: r.execution.totalLiquidityUsd,
      estimatedExitSlippagePct: r.estimatedExitSlippagePct,
      exitCostUsd: r.exitCostUsd,
      netLiquidationValueUsd: r.netLiquidationValueUsd,
      annualizedVolatilityPct: r.tailStats
        ? r.tailStats.annualizedVolatilityPct
        : null,
      var95Pct: r.tailStats ? r.tailStats.var95Pct : null,
      cvar95Pct: r.tailStats ? r.tailStats.cvar95Pct : null,
      betaToSol: r.tailStats ? r.tailStats.betaToSol : null,
      riskContributionPct,
      tailRiskScore: r.assessment.overallScore,
      verdict: r.assessment.verdict,
      primaryPoolAddress: r.pos.primaryPoolAddress ?? null,
    };
  });

  // 3 concrete SOL crash stress scenarios with panic liquidity crunch multipliers
  const scenarioConfigs = [
    { name: "SOL -15% Pullback", solShockPct: -15, liquidityCrunchFactor: 1.0 },
    {
      name: "SOL -30% Flash Crash",
      solShockPct: -30,
      liquidityCrunchFactor: 1.5,
    },
    {
      name: "SOL -50% Tail Event",
      solShockPct: -50,
      liquidityCrunchFactor: 2.25,
    },
  ];

  const stressScenarios: StressScenarioResult[] = scenarioConfigs.map((cfg) => {
    let totalPostShockGrossUsd = 0;
    let totalPanicExitHaircutUsd = 0;

    for (const r of positionRecords) {
      if (r.pos.grossValueUsd <= 0) continue;
      const effectiveBeta =
        r.tailStats && r.tailStats.betaToSol !== null
          ? clamp(r.tailStats.betaToSol, -0.5, 3.5)
          : 1.2;

      const assetReturnFrac = clamp(
        (cfg.solShockPct / 100) * effectiveBeta,
        -0.95,
        1.0
      );
      const postShockGross = Math.max(
        0,
        finiteOr(r.pos.grossValueUsd * (1 + assetReturnFrac), 0)
      );
      totalPostShockGrossUsd += postShockGross;

      const maxSlipCap =
        r.execution.totalLiquidityUsd > 0 ? MAX_ACTIVE_SLIPPAGE_PCT : 100;
      const panicSlippagePct = clamp(
        r.estimatedExitSlippagePct * cfg.liquidityCrunchFactor,
        0,
        maxSlipCap
      );
      totalPanicExitHaircutUsd += finiteOr(
        postShockGross * (panicSlippagePct / 100),
        0
      );
    }

    const projectedMarkToMarketLossUsd = Math.max(
      0,
      finiteOr(totalGrossValueUsd - totalPostShockGrossUsd, 0)
    );
    const projectedMarkToMarketLossPct =
      totalGrossValueUsd > 0
        ? clamp((projectedMarkToMarketLossUsd / totalGrossValueUsd) * 100, 0, 100)
        : 0;

    const totalStressedLossUsd = clamp(
      projectedMarkToMarketLossUsd + totalPanicExitHaircutUsd,
      0,
      totalGrossValueUsd
    );
    const totalStressedLossPct =
      totalGrossValueUsd > 0
        ? clamp((totalStressedLossUsd / totalGrossValueUsd) * 100, 0, 100)
        : 0;
    const postShockNetValueUsd = Math.max(
      0,
      finiteOr(totalGrossValueUsd - totalStressedLossUsd, 0)
    );

    return {
      name: cfg.name,
      solShockPct: cfg.solShockPct,
      projectedMarkToMarketLossUsd,
      projectedMarkToMarketLossPct,
      projectedPanicExitHaircutUsd: finiteOr(totalPanicExitHaircutUsd, 0),
      totalStressedLossUsd,
      totalStressedLossPct,
      postShockNetValueUsd,
    };
  });

  // Portfolio-level risk score & verdict
  let weightedPositionScore = 0;
  for (const r of positionRecords) {
    weightedPositionScore += r.weight * r.assessment.overallScore;
  }
  const concentrationPenalty = hhi > 0.5 ? (hhi - 0.5) * 16 : 0;
  const diversificationBonus =
    diversificationRatio !== null && diversificationRatio > 1.05
      ? Math.min(8, (diversificationRatio - 1) * 12)
      : 0;
  const overallRiskScore =
    totalGrossValueUsd > 0
      ? clamp(
          weightedPositionScore + concentrationPenalty - diversificationBonus,
          0,
          100
        )
      : 0;

  const hasMajorBlocked = positions.some(
    (p) => p.verdict === "BLOCK" && p.weightPct >= 25
  );
  const blockedPositions = positions.filter((p) => p.verdict === "BLOCK");

  let overallVerdict: RiskVerdict = "PASS";
  if (
    weightedExitSlippagePct > safeMaxSlip * 2 ||
    overallRiskScore >= 75 ||
    hasMajorBlocked
  ) {
    overallVerdict = "BLOCK";
  } else if (
    weightedExitSlippagePct > safeMaxSlip ||
    overallRiskScore >= 50 ||
    blockedPositions.length > 0
  ) {
    overallVerdict = "CAUTION";
  }

  // Actionable portfolio warnings
  if (weightedExitSlippagePct > safeMaxSlip) {
    warnings.push(
      `Portfolio weighted exit slippage (${weightedExitSlippagePct.toFixed(2)}%) exceeds ${safeMaxSlip.toFixed(2)}% guard ($${Math.round(totalExitCostUsd).toLocaleString("en-US")} immediate liquidation haircut)`
    );
  }
  if (hhi > 0.45 && positions.length > 0) {
    warnings.push(
      `High portfolio concentration (HHI ${hhi.toFixed(2)}, ${effectiveNumBets.toFixed(2)} effective bets)`
    );
  }
  if (blockedPositions.length > 0) {
    const labels = blockedPositions
      .map((p) => `${p.symbol} (${p.weightPct.toFixed(1)}%)`)
      .join(", ");
    warnings.push(`Blocked positions failing liquidity/tail gates: ${labels}`);
  }
  if (portfolioCvar95Pct !== null && portfolioCvar95Pct >= 8) {
    warnings.push(
      `Elevated 95% portfolio CVaR of ${portfolioCvar95Pct.toFixed(2)}% ($${Math.round(portfolioCvar95Usd ?? 0).toLocaleString("en-US")} expected tail loss per period)`
    );
  }
  if (avgOffDiagCorrelation !== null && avgOffDiagCorrelation >= 0.75) {
    warnings.push(
      `High average pairwise correlation (${avgOffDiagCorrelation.toFixed(2)}) reduces diversification during SOL drawdowns`
    );
  }

  return {
    totalGrossValueUsd,
    totalExitCostUsd,
    totalNetLiquidationValueUsd,
    weightedExitSlippagePct,
    hhi,
    effectiveNumBets,
    portfolioVolatilityPct,
    undiversifiedVolatilityPct,
    diversificationRatio,
    portfolioVar95Pct,
    portfolioVar99Pct,
    portfolioCvar95Pct,
    portfolioCvar99Pct,
    portfolioVar95Usd,
    portfolioCvar95Usd,
    portfolioBetaToSol,
    overallVerdict,
    overallRiskScore,
    positions,
    correlationMatrix,
    stressScenarios,
    warnings,
  };
}
