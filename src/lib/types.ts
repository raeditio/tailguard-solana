export type CoinGeckoTier =
  | "coingecko-pro"
  | "coingecko-demo"
  | "geckoterminal-public";

export type RiskVerdict = "PASS" | "CAUTION" | "BLOCK";

export interface OhlcvCandle {
  /** Unix timestamp in seconds */
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TokenMetadata {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  imageUrl?: string | null;
  coingeckoCoinId?: string | null;
}

export interface PoolSnapshot {
  poolAddress: string;
  name: string;
  dexId: string;
  dexName: string;
  baseToken: TokenMetadata;
  quoteToken: TokenMetadata;
  basePriceUsd: number;
  quotePriceUsd: number;
  reserveUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number;
  volume1hUsd: number;
  priceChange24hPct: number;
  priceChange1hPct: number;
  buys24h: number;
  sells24h: number;
  buyers24h: number;
  sellers24h: number;
  poolCreatedAt: string | null;
  poolAgeDays: number | null;
}

export interface ExecutionSlippagePoint {
  tradeUsd: number;
  estimatedSlippagePct: number;
  effectivePriceImpactUsd: number;
  netProceedsUsd: number;
  verdict: RiskVerdict;
}

export interface ExecutionRiskMetrics {
  totalLiquidityUsd: number;
  effectivePoolCount: number;
  topPoolSharePct: number;
  volume24hUsd: number;
  volumeToLiquidityRatio: number;
  fdvToLiquidityRatio: number | null;
  orderFlowImbalance: number; // [-1, +1] where +1 = 100% buys, -1 = 100% sells
  buys24h: number;
  sells24h: number;
  newestPrimaryPoolAgeDays: number | null;
  estimatedSlippagePct: number;
  maxSafePositionUsd: number;
  daysToExitAt10PctVol: number | null;
  slippageCurve: ExecutionSlippagePoint[];
}

export interface TailStatsMetrics {
  sampleCount: number;
  intervalLabel: string;
  annualizedVolatilityPct: number;
  var95Pct: number; // Positive loss magnitude in %
  var99Pct: number;
  cvar95Pct: number; // Expected Shortfall >= VaR
  cvar99Pct: number;
  maxDrawdownPct: number;
  maxDrawdownPeakTs: number | null;
  maxDrawdownTroughTs: number | null;
  betaToSol: number | null;
  correlationToSol: number | null;
  sortinoRatio: number | null;
  skewness: number | null;
  excessKurtosis: number | null;
}

export interface TailRiskSubScores {
  liquidityAndSlippage: number; // 0..100 (weight 30%)
  tailVolatilityAndKurtosis: number; // 0..100 (weight 25%)
  fdvAndConcentration: number; // 0..100 (weight 20%)
  orderFlowAndMomentum: number; // 0..100 (weight 15%)
  poolMaturity: number; // 0..100 (weight 10%)
}

export interface TailRiskAssessment {
  overallScore: number; // 0..100 (higher = riskier)
  grade: "A" | "B" | "C" | "D" | "F";
  verdict: RiskVerdict;
  reasons: string[];
  subScores: TailRiskSubScores;
}

export interface ScannerPoolItem {
  pool: PoolSnapshot;
  execution: ExecutionRiskMetrics;
  assessment: TailRiskAssessment;
}

export interface ScannerResponse {
  dataSourceTier: CoinGeckoTier;
  fetchedAt: string;
  duration: string;
  tradeSizeUsd: number;
  maxSlippagePct: number;
  items: ScannerPoolItem[];
  cacheHit: boolean;
}

export interface JupiterComparison {
  available: boolean;
  inputMint: string;
  outputMint: string;
  tradeSizeUsd: number;
  quotedPriceImpactPct: number | null;
  expectedOutUsd: number | null;
  coingeckoSpotMidUsd: number | null;
  spotVsRouteDiffPct: number | null;
  routeLabels: string[];
  error?: string;
}

export interface TokenAuditResponse {
  dataSourceTier: CoinGeckoTier;
  fetchedAt: string;
  token: TokenMetadata;
  spotPriceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  priceChange24hPct: number;
  tradeSizeUsd: number;
  maxSlippagePct: number;
  pools: PoolSnapshot[];
  ohlcv: OhlcvCandle[];
  execution: ExecutionRiskMetrics;
  tailStats: TailStatsMetrics | null;
  assessment: TailRiskAssessment;
  jupiter: JupiterComparison;
  blinkUrl: string;
  mathAudit: {
    slippageFormula: string;
    varFormula: string;
    cvarFormula: string;
    maxSafeSizeFormula: string;
    primaryPoolAddress: string | null;
    solBenchmarkPoolAddress: string | null;
    candleCount: number;
    observedPoolCount: number;
  };
}

export interface WalletHoldingInput {
  mint: string;
  symbol?: string;
  name?: string;
  uiAmount: number;
  decimals?: number;
}

export interface PortfolioPositionReport {
  mint: string;
  symbol: string;
  name: string;
  imageUrl?: string | null;
  uiAmount: number;
  priceUsd: number;
  grossValueUsd: number;
  weightPct: number;
  totalLiquidityUsd: number;
  estimatedExitSlippagePct: number;
  exitCostUsd: number;
  netLiquidationValueUsd: number;
  annualizedVolatilityPct: number | null;
  var95Pct: number | null;
  cvar95Pct: number | null;
  betaToSol: number | null;
  riskContributionPct: number | null;
  tailRiskScore: number;
  verdict: RiskVerdict;
  primaryPoolAddress: string | null;
}

export interface StressScenarioResult {
  name: string;
  solShockPct: number;
  projectedMarkToMarketLossUsd: number;
  projectedMarkToMarketLossPct: number;
  projectedPanicExitHaircutUsd: number;
  totalStressedLossUsd: number;
  totalStressedLossPct: number;
  postShockNetValueUsd: number;
}

export interface PortfolioRiskResponse {
  dataSourceTier: CoinGeckoTier;
  fetchedAt: string;
  source: "wallet" | "custom";
  walletAddress: string | null;
  totalGrossValueUsd: number;
  totalExitCostUsd: number;
  totalNetLiquidationValueUsd: number;
  weightedExitSlippagePct: number;
  hhi: number;
  effectiveNumBets: number;
  portfolioVolatilityPct: number | null;
  undiversifiedVolatilityPct: number | null;
  diversificationRatio: number | null;
  portfolioVar95Pct: number | null;
  portfolioVar99Pct: number | null;
  portfolioCvar95Pct: number | null;
  portfolioCvar99Pct: number | null;
  portfolioVar95Usd: number | null;
  portfolioCvar95Usd: number | null;
  portfolioBetaToSol: number | null;
  overallVerdict: RiskVerdict;
  overallRiskScore: number;
  positions: PortfolioPositionReport[];
  correlationMatrix: {
    symbols: string[];
    mints: string[];
    matrix: number[][];
  };
  stressScenarios: StressScenarioResult[];
  warnings: string[];
}
