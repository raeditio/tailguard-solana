"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Layers,
  RefreshCw,
  Route,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XOctagon,
  Zap,
} from "lucide-react";
import { PriceOhlcvChart, SlippageCurveChart } from "@/components/Charts";
import {
  formatNumber,
  formatPct,
  formatUsd,
  scoreBarClass,
  scoreColorClass,
  shortAddress,
  verdictBadgeClasses,
} from "@/lib/format";
import type { TokenAuditResponse } from "@/lib/types";

interface QuickTokenChip {
  symbol: string;
  mint: string;
}

const QUICK_TOKENS: QuickTokenChip[] = [
  { symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { symbol: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { symbol: "WIF", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" },
  { symbol: "RAY", mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R" },
  { symbol: "PYTH", mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3" },
  { symbol: "JTO", mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL" },
  { symbol: "POPCAT", mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr" },
  { symbol: "PENGU", mint: "2zMMhcVQEXDtdECLnfKX759f3c3hB4K2kG62aL5f26p" },
  { symbol: "SOL", mint: "So11111111111111111111111111111111111111112" },
];

const TICKET_OPTIONS = [
  { label: "$1K", value: 1_000 },
  { label: "$10K", value: 10_000 },
  { label: "$25K", value: 25_000 },
  { label: "$50K", value: 50_000 },
  { label: "$100K", value: 100_000 },
];
const SLIPPAGE_OPTIONS = [1, 2, 5];

interface BlinkActionLink {
  type?: string;
  label: string;
  href: string;
  parameters?: Array<{
    name: string;
    label?: string;
    type?: string;
    required?: boolean;
  }>;
}

interface BlinkActionPayload {
  type?: string;
  icon?: string;
  title?: string;
  description?: string;
  label?: string;
  disabled?: boolean;
  error?: { message?: string };
  links?: {
    actions?: BlinkActionLink[];
  };
  message?: string;
}

const SOL_MINT_ADDR = "So11111111111111111111111111111111111111112";
const USDC_MINT_ADDR = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export interface TokenAuditTabProps {
  mint: string;
  tradeSizeUsd: number;
  maxSlippagePct: number;
  connectedAddress?: string | null;
  onMintChange: (mint: string) => void;
  onTradeSizeChange: (val: number) => void;
  onMaxSlippageChange: (val: number) => void;
}

export function TokenAuditTab({
  mint,
  tradeSizeUsd,
  maxSlippagePct,
  connectedAddress,
  onMintChange,
  onTradeSizeChange,
  onMaxSlippageChange,
}: TokenAuditTabProps) {
  const [mintInput, setMintInput] = useState(mint);
  const [data, setData] = useState<TokenAuditResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedMint, setCopiedMint] = useState(false);
  const [copiedBlink, setCopiedBlink] = useState(false);
  const [mathOpen, setMathOpen] = useState(false);

  const [blinkLoading, setBlinkLoading] = useState(false);
  const [blinkPayload, setBlinkPayload] = useState<BlinkActionPayload | null>(
    null
  );
  const [blinkError, setBlinkError] = useState<string | null>(null);
  const [showRawBlinkJson, setShowRawBlinkJson] = useState(false);

  const [swapSide, setSwapSide] = useState<"buy" | "sell">("buy");
  const [swapAmount, setSwapAmount] = useState<string>("0.25");
  const [swapLoading, setSwapLoading] = useState(false);
  const [swapError, setSwapError] = useState<string | null>(null);
  const [swapResult, setSwapResult] = useState<{
    signature?: string;
    priceImpactPct: number;
    routeLabels: string[];
    platformFeeBpsApplied: number;
  } | null>(null);

  useEffect(() => {
    setMintInput(mint);
  }, [mint]);

  const fetchAudit = useCallback(async () => {
    const cleanMint = mint.trim();
    if (!cleanMint) return;
    setLoading(true);
    setError(null);
    setBlinkPayload(null);
    setBlinkError(null);

    try {
      const params = new URLSearchParams({
        tradeSizeUsd: String(tradeSizeUsd),
        maxSlippagePct: String(maxSlippagePct),
      });
      const res = await fetch(
        `/api/token/${encodeURIComponent(cleanMint)}?${params.toString()}`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as TokenAuditResponse & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || `Token audit returned HTTP ${res.status}`);
      }
      setData(json);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to audit Solana token."
      );
    } finally {
      setLoading(false);
    }
  }, [mint, tradeSizeUsd, maxSlippagePct]);

  useEffect(() => {
    void fetchAudit();
  }, [fetchAudit]);

  const handleSubmitMint = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = mintInput.trim();
    if (!trimmed) return;
    if (trimmed === mint) {
      void fetchAudit();
    } else {
      onMintChange(trimmed);
    }
  };

  const handleCopyText = async (
    value: string,
    setter: (v: boolean) => void
  ) => {
    try {
      await navigator.clipboard.writeText(value);
      setter(true);
      window.setTimeout(() => setter(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handlePreviewBlink = async () => {
    if (!data) return;
    setBlinkLoading(true);
    setBlinkError(null);
    try {
      const url = `/api/actions/guard?mint=${encodeURIComponent(data.token.mint)}&maxSlippagePct=${data.maxSlippagePct}`;
      const res = await fetch(url, { cache: "no-store" });
      const json = (await res.json()) as BlinkActionPayload;
      if (!res.ok) {
        throw new Error(json.message || `Blink endpoint HTTP ${res.status}`);
      }
      setBlinkPayload(json);
    } catch (err) {
      setBlinkError(
        err instanceof Error ? err.message : "Failed to load Solana Blink JSON."
      );
    } finally {
      setBlinkLoading(false);
    }
  };

  const subScoreItems = data
    ? [
        {
          label: "Liquidity & Execution Slippage",
          weight: "30%",
          value: data.assessment.subScores.liquidityAndSlippage,
        },
        {
          label: "Tail Volatility & Excess Kurtosis",
          weight: "25%",
          value: data.assessment.subScores.tailVolatilityAndKurtosis,
        },
        {
          label: "FDV / TVL & Pool Concentration",
          weight: "20%",
          value: data.assessment.subScores.fdvAndConcentration,
        },
        {
          label: "Order Flow Imbalance & Momentum",
          weight: "15%",
          value: data.assessment.subScores.orderFlowAndMomentum,
        },
        {
          label: "Primary Pool Maturity",
          weight: "10%",
          value: data.assessment.subScores.poolMaturity,
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* Selector & Guard Controls */}
      <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
        <div className="flex flex-col gap-3">
          {/* Quick-pick token chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
              Quick Audit:
            </span>
            {QUICK_TOKENS.map((qt) => {
              const active = qt.mint === mint;
              return (
                <button
                  key={qt.mint}
                  type="button"
                  onClick={() => onMintChange(qt.mint)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold transition ${
                    active
                      ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                      : "border-slate-800 bg-[#070b11] text-slate-300 hover:border-slate-600 hover:text-white"
                  }`}
                >
                  {qt.symbol}
                </button>
              );
            })}
          </div>

          {/* Custom Mint Form + Ticket & Slippage Guard */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <form
              onSubmit={handleSubmitMint}
              className="flex flex-1 items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={mintInput}
                  onChange={(e) => setMintInput(e.target.value)}
                  placeholder="Paste any Solana SPL token mint address..."
                  className="w-full rounded-lg border border-slate-800 bg-[#070b11] py-2 pl-9 pr-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/50 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                />
                <span>Audit Mint</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Ticket
                </span>
                <div className="inline-flex rounded-lg border border-slate-800 bg-[#070b11] p-0.5">
                  {TICKET_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => onTradeSizeChange(opt.value)}
                      className={`rounded-md px-2 py-1 text-xs font-medium tabular-nums transition ${
                        tradeSizeUsd === opt.value
                          ? "bg-cyan-500/20 text-cyan-200"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Guard
                </span>
                <div className="inline-flex rounded-lg border border-slate-800 bg-[#070b11] p-0.5">
                  {SLIPPAGE_OPTIONS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => onMaxSlippageChange(pct)}
                      className={`rounded-md px-2 py-1 text-xs font-medium tabular-nums transition ${
                        maxSlippagePct === pct
                          ? "bg-rose-500/20 text-rose-200"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Loading / Error states */}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchAudit()}
            className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1 font-medium hover:bg-rose-500/30"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !data && (
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-xl border border-slate-800 bg-[#0d131d]" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-xl border border-slate-800 bg-[#0d131d]"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="h-64 animate-pulse rounded-xl border border-slate-800 bg-[#0d131d]" />
            <div className="h-64 animate-pulse rounded-xl border border-slate-800 bg-[#0d131d]" />
          </div>
        </div>
      )}

      {data && (
        <>
          {/* Token Header + Risk Gate Verdict Banner */}
          <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3.5">
                {data.token.imageUrl ? (
                  <img
                    src={data.token.imageUrl}
                    alt={data.token.symbol}
                    className="h-12 w-12 rounded-full border border-slate-700 bg-slate-900 object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-800 font-mono text-sm font-bold text-slate-200">
                    {data.token.symbol.slice(0, 4).toUpperCase()}
                  </div>
                )}

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-slate-100">
                      {data.token.symbol}
                    </h2>
                    <span className="text-sm text-slate-400">
                      {data.token.name}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(data.token.mint, setCopiedMint)
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#070b11] px-2 py-0.5 font-mono text-[11px] text-slate-400 transition hover:border-slate-600 hover:text-slate-200"
                      title="Copy mint address"
                    >
                      <span>{shortAddress(data.token.mint, 5)}</span>
                      {copiedMint ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-4 text-xs tabular-nums">
                    <span className="font-mono text-base font-bold text-white">
                      {formatUsd(data.spotPriceUsd)}
                    </span>
                    <span
                      className={`font-semibold ${
                        data.priceChange24hPct >= 0
                          ? "text-emerald-400"
                          : "text-rose-400"
                      }`}
                    >
                      24h {formatPct(data.priceChange24hPct, 2, true)}
                    </span>
                    <span className="text-slate-400">
                      FDV:{" "}
                      <strong className="text-slate-200">
                        {formatUsd(data.fdvUsd, true)}
                      </strong>
                    </span>
                    <span className="text-slate-400">
                      MCap:{" "}
                      <strong className="text-slate-200">
                        {formatUsd(data.marketCapUsd, true)}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-lg border border-slate-800 bg-[#070b11] px-3.5 py-2 text-right tabular-nums">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">
                    Tail Risk Score
                  </div>
                  <div className="flex items-baseline justify-end gap-1.5">
                    <span
                      className={`font-mono text-xl font-bold ${scoreColorClass(data.assessment.overallScore)}`}
                    >
                      {Math.round(data.assessment.overallScore)}
                    </span>
                    <span className="text-xs text-slate-500">/100</span>
                    <span className="ml-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-xs font-bold text-slate-200">
                      Grade {data.assessment.grade}
                    </span>
                  </div>
                </div>

                <div
                  className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold tracking-wide ${verdictBadgeClasses(data.assessment.verdict)}`}
                >
                  {data.assessment.verdict === "PASS" ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : data.assessment.verdict === "CAUTION" ? (
                    <ShieldAlert className="h-5 w-5" />
                  ) : (
                    <XOctagon className="h-5 w-5" />
                  )}
                  <span>RISK GATE: {data.assessment.verdict}</span>
                </div>
              </div>
            </div>

            {/* Bulleted Risk Gate Reasons */}
            {data.assessment.reasons.length > 0 && (
              <div
                className={`mt-4 rounded-lg border p-3.5 text-xs ${
                  data.assessment.verdict === "PASS"
                    ? "border-emerald-500/25 bg-emerald-500/5 text-emerald-200"
                    : data.assessment.verdict === "CAUTION"
                      ? "border-amber-500/30 bg-amber-500/5 text-amber-200"
                      : "border-rose-500/35 bg-rose-500/10 text-rose-200"
                }`}
              >
                <div className="mb-1.5 font-semibold uppercase tracking-wider text-[10px] opacity-80">
                  Pre-Trade Execution Gate Diagnostics
                </div>
                <ul className="list-disc space-y-1 pl-4 leading-relaxed">
                  {data.assessment.reasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* 4-Card KPI Grid */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {/* KPI 1: Multi-Pool Liquidity */}
            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Total Multi-Pool Liquidity</span>
                <Layers className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-100 tabular-nums">
                {formatUsd(data.execution.totalLiquidityUsd, true)}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400 tabular-nums">
                <span>
                  {data.pools.length} pools (eff.{" "}
                  {data.execution.effectivePoolCount.toFixed(1)})
                </span>
                <span>
                  Top share {formatPct(data.execution.topPoolSharePct, 1)}
                </span>
              </div>
            </div>

            {/* KPI 2: Exit Slippage vs Max Safe Size */}
            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Exit Slippage @ {formatUsd(data.tradeSizeUsd, true)}</span>
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                <span
                  className={`text-2xl font-bold ${
                    data.execution.estimatedSlippagePct > data.maxSlippagePct
                      ? "text-rose-400"
                      : "text-emerald-400"
                  }`}
                >
                  {formatPct(data.execution.estimatedSlippagePct)}
                </span>
                <span className="text-xs text-slate-500">
                  vs {data.maxSlippagePct}% guard
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span>
                  Max Safe:{" "}
                  <strong className="text-slate-200">
                    {formatUsd(data.execution.maxSafePositionUsd, true)}
                  </strong>
                </span>
                {data.execution.daysToExitAt10PctVol !== null && (
                  <span>
                    {data.execution.daysToExitAt10PctVol.toFixed(2)}d @10% vol
                  </span>
                )}
              </div>
            </div>

            {/* KPI 3: Historical VaR & CVaR */}
            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Historical 1h VaR / CVaR</span>
                <AlertTriangle className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                <span className="text-2xl font-bold text-amber-300">
                  {data.tailStats ? formatPct(data.tailStats.var95Pct) : "—"}
                </span>
                <span className="text-xs text-rose-300">
                  CVaR95{" "}
                  {data.tailStats ? formatPct(data.tailStats.cvar95Pct) : "—"}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span>
                  99% VaR:{" "}
                  <strong className="text-slate-200">
                    {data.tailStats ? formatPct(data.tailStats.var99Pct) : "—"}
                  </strong>
                </span>
                <span>
                  99% CVaR:{" "}
                  <strong className="text-rose-300">
                    {data.tailStats ? formatPct(data.tailStats.cvar99Pct) : "—"}
                  </strong>
                </span>
              </div>
            </div>

            {/* KPI 4: Annualized Vol & Beta to SOL */}
            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Ann. Volatility &amp; SOL Beta</span>
                <Activity className="h-4 w-4 text-rose-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                <span className="text-2xl font-bold text-slate-100">
                  {data.tailStats
                    ? formatPct(data.tailStats.annualizedVolatilityPct, 0)
                    : "—"}
                </span>
                <span className="text-xs text-cyan-300">
                  β{" "}
                  {data.tailStats?.betaToSol !== null &&
                  data.tailStats?.betaToSol !== undefined
                    ? data.tailStats.betaToSol.toFixed(2)
                    : "—"}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span>
                  ρ(SOL):{" "}
                  <strong className="text-slate-200">
                    {data.tailStats?.correlationToSol !== null &&
                    data.tailStats?.correlationToSol !== undefined
                      ? data.tailStats.correlationToSol.toFixed(2)
                      : "—"}
                  </strong>
                </span>
                <span>
                  Kurtosis:{" "}
                  <strong className="text-slate-200">
                    {data.tailStats?.excessKurtosis !== null &&
                    data.tailStats?.excessKurtosis !== undefined
                      ? data.tailStats.excessKurtosis.toFixed(1)
                      : "—"}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* 2-Column Charts */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <PriceOhlcvChart
              candles={data.ohlcv}
              symbol={data.token.symbol}
              maxDrawdownPeakTs={data.tailStats?.maxDrawdownPeakTs}
              maxDrawdownTroughTs={data.tailStats?.maxDrawdownTroughTs}
              maxDrawdownPct={data.tailStats?.maxDrawdownPct}
            />
            <SlippageCurveChart
              curve={data.execution.slippageCurve}
              maxSlippagePct={data.maxSlippagePct}
              activeTradeUsd={data.tradeSizeUsd}
              maxSafePositionUsd={data.execution.maxSafePositionUsd}
            />
          </div>

          {/* Jupiter Route Check + 5-Factor Tail Risk Decomposition */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* CoinGecko Spot vs Live Jupiter Route Check */}
            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Route className="h-4 w-4 text-cyan-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    CoinGecko Spot vs Live Jupiter Route Check
                  </h3>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    data.jupiter.available
                      ? "border border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                      : "border border-slate-700 bg-slate-800 text-slate-400"
                  }`}
                >
                  {data.jupiter.available ? "LIVE QUOTE" : "UNAVAILABLE"}
                </span>
              </div>

              {data.jupiter.available ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                    <div className="rounded-lg border border-slate-800 bg-[#070b11] p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">
                        CoinGecko Spot Mid
                      </div>
                      <div className="mt-1 font-mono text-sm font-bold text-slate-100">
                        {formatUsd(data.jupiter.coingeckoSpotMidUsd)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-800 bg-[#070b11] p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">
                        Jupiter Expected Out
                      </div>
                      <div className="mt-1 font-mono text-sm font-bold text-emerald-300">
                        {formatUsd(data.jupiter.expectedOutUsd)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-800 bg-[#070b11] p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">
                        Jupiter Quoted Impact
                      </div>
                      <div
                        className={`mt-1 font-mono text-sm font-bold ${
                          (data.jupiter.quotedPriceImpactPct ?? 0) >
                          data.maxSlippagePct
                            ? "text-rose-400"
                            : "text-emerald-400"
                        }`}
                      >
                        {formatPct(data.jupiter.quotedPriceImpactPct)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-800 bg-[#070b11] p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">
                        Spot vs Route Spread
                      </div>
                      <div
                        className={`mt-1 font-mono text-sm font-bold ${
                          Math.abs(data.jupiter.spotVsRouteDiffPct ?? 0) > 2
                            ? "text-amber-300"
                            : "text-slate-200"
                        }`}
                      >
                        {formatPct(data.jupiter.spotVsRouteDiffPct, 2, true)}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
                      Aggregated Solana Route Venues (Ticket{" "}
                      {formatUsd(data.jupiter.tradeSizeUsd, true)})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {data.jupiter.routeLabels.length > 0 ? (
                        data.jupiter.routeLabels.map((label, idx) => (
                          <span
                            key={`${label}-${idx}`}
                            className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-200"
                          >
                            {label}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-slate-500">
                          Direct Jupiter route
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-800 bg-[#070b11] p-4 text-xs leading-relaxed text-slate-400">
                  <p className="font-medium text-slate-300">
                    Live Jupiter route quote could not be retrieved for this
                    ticket.
                  </p>
                  {data.jupiter.error && (
                    <p className="mt-1 font-mono text-[11px] text-amber-300/90">
                      {data.jupiter.error}
                    </p>
                  )}
                  <p className="mt-2 text-[11px] text-slate-500">
                    TailGuard continues enforcing execution risk gates directly
                    from CoinGecko multi-pool Solana reserve depth.
                  </p>
                </div>
              )}
            </div>

            {/* 5-Factor Tail Risk Decomposition */}
            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    5-Factor Tail Risk Decomposition
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  0 = Safe · 100 = Severe
                </span>
              </div>

              <div className="space-y-3">
                {subScoreItems.map((factor) => (
                  <div key={factor.label}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="text-slate-300">
                        {factor.label}{" "}
                        <span className="text-[10px] text-slate-500">
                          ({factor.weight})
                        </span>
                      </span>
                      <span
                        className={`font-mono font-bold tabular-nums ${scoreColorClass(factor.value)}`}
                      >
                        {Math.round(factor.value)}/100
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(2, factor.value))}%`,
                        }}
                        className={`h-full rounded-full transition-all ${scoreBarClass(factor.value)}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Risk-Gated Swap via Jupiter */}
          {(() => {
            const isSol = mint === SOL_MINT_ADDR;
            const inputMint =
              swapSide === "buy"
                ? isSol
                  ? USDC_MINT_ADDR
                  : SOL_MINT_ADDR
                : mint;
            const outputMint =
              swapSide === "buy"
                ? mint
                : isSol
                  ? USDC_MINT_ADDR
                  : SOL_MINT_ADDR;
            const inputSymbol =
              swapSide === "buy"
                ? isSol
                  ? "USDC"
                  : "SOL"
                : data.token.symbol;
            const outputSymbol =
              swapSide === "buy"
                ? data.token.symbol
                : isSol
                  ? "USDC"
                  : "SOL";
            const jupExternalUrl = `https://jup.ag/swap/${inputMint}-${outputMint}`;

            const handleExecuteSwap = async () => {
              if (!connectedAddress) return;
              const numericAmount = Number(swapAmount);
              if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
                setSwapError("Enter a positive swap amount.");
                return;
              }
              setSwapLoading(true);
              setSwapError(null);
              setSwapResult(null);
              try {
                const res = await fetch("/api/swap", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    inputMint,
                    outputMint,
                    amountUi: numericAmount,
                    maxSlippagePct,
                    userPublicKey: connectedAddress,
                  }),
                });
                const json = (await res.json()) as {
                  swapTransaction?: string;
                  priceImpactPct?: number;
                  routeLabels?: string[];
                  platformFeeBpsApplied?: number;
                  error?: string;
                };
                if (!res.ok || !json.swapTransaction) {
                  throw new Error(json.error || `Swap build failed (HTTP ${res.status})`);
                }

                const binaryStr = atob(json.swapTransaction);
                const txBytes = new Uint8Array(binaryStr.length);
                for (let i = 0; i < binaryStr.length; i += 1) {
                  txBytes[i] = binaryStr.charCodeAt(i);
                }

                const w = window as unknown as {
                  phantom?: { solana?: { signAndSendTransaction?: (tx: unknown) => Promise<{ signature: string }> } };
                  solflare?: { signAndSendTransaction?: (tx: unknown) => Promise<{ signature: string }> };
                  solana?: { signAndSendTransaction?: (tx: unknown) => Promise<{ signature: string }> };
                };
                const provider = w.phantom?.solana ?? w.solflare ?? w.solana;
                if (!provider?.signAndSendTransaction) {
                  throw new Error(
                    "Connected wallet does not expose signAndSendTransaction. Use Open on Jupiter instead."
                  );
                }

                const txObj = { serialize: () => txBytes };
                const sent = await provider.signAndSendTransaction(txObj);
                setSwapResult({
                  signature: sent?.signature,
                  priceImpactPct: json.priceImpactPct ?? 0,
                  routeLabels: json.routeLabels ?? [],
                  platformFeeBpsApplied: json.platformFeeBpsApplied ?? 0,
                });
              } catch (err) {
                setSwapError(
                  err instanceof Error ? err.message : "Swap failed or rejected."
                );
              } finally {
                setSwapLoading(false);
              }
            };

            return (
              <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-5">
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Route className="h-4 w-4 text-cyan-400" />
                      <h3 className="text-sm font-semibold text-slate-100">
                        Risk-Gated Swap via Jupiter
                      </h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${verdictBadgeClasses(data.assessment.verdict)}`}
                      >
                        Gate: {data.assessment.verdict}
                      </span>
                      <span className="rounded-full border border-slate-700 bg-[#070b11] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                        Max Slippage: {maxSlippagePct}%
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Re-checks TailGuard liquidity gates server-side before building a Jupiter v1 swap transaction.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border border-slate-700 bg-[#070b11] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setSwapSide("buy");
                          setSwapAmount(isSol ? "100" : "0.25");
                          setSwapError(null);
                        }}
                        className={`rounded-md px-2.5 py-1 font-medium transition ${
                          swapSide === "buy"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        Buy {data.token.symbol} with {isSol ? "USDC" : "SOL"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSwapSide("sell");
                          setSwapAmount("100");
                          setSwapError(null);
                        }}
                        className={`rounded-md px-2.5 py-1 font-medium transition ${
                          swapSide === "sell"
                            ? "bg-amber-500/20 text-amber-300"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        Sell {data.token.symbol} → {isSol ? "USDC" : "SOL"}
                      </button>
                    </div>

                    <div className="flex items-center rounded-lg border border-slate-700 bg-[#070b11] px-2.5 py-1">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={swapAmount}
                        onChange={(e) => setSwapAmount(e.target.value)}
                        aria-label="Swap amount"
                        className="w-20 bg-transparent font-mono text-xs text-slate-100 focus:outline-none"
                      />
                      <span className="ml-1 font-mono text-[11px] text-slate-400">
                        {inputSymbol}
                      </span>
                    </div>

                    {connectedAddress ? (
                      <button
                        type="button"
                        onClick={() => void handleExecuteSwap()}
                        disabled={swapLoading}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>
                          {swapLoading
                            ? "Building..."
                            : `Sign & Swap (${inputSymbol} → ${outputSymbol})`}
                        </span>
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        Connect wallet in header to sign in-app
                      </span>
                    )}

                    <a
                      href={jupExternalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070b11] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300"
                    >
                      <span>Open on Jupiter</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                {swapError && (
                  <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {swapError}
                  </div>
                )}

                {swapResult && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                    <span>
                      Swap submitted · Impact {swapResult.priceImpactPct.toFixed(2)}%
                      {swapResult.routeLabels.length > 0
                        ? ` · Route: ${swapResult.routeLabels.join(" → ")}`
                        : ""}
                    </span>
                    {swapResult.signature && (
                      <a
                        href={`https://solscan.io/tx/${swapResult.signature}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono underline hover:text-white"
                      >
                        <span>View on Solscan</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Solana Actions / Blink Card Preview */}
          <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-slate-100">
                    Solana Actions / Risk-Gated Blink Endpoint
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  Shareable Solana Action that re-verifies CoinGecko pool depth
                  &amp; Jupiter impact server-side before returning any swap
                  transaction.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(data.blinkUrl, setCopiedBlink)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070b11] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500"
                >
                  {copiedBlink ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedBlink ? "Copied URL" : "Copy Blink URL"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePreviewBlink()}
                  disabled={blinkLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-50"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>
                    {blinkLoading
                      ? "Fetching Blink..."
                      : "Preview Live Blink JSON"}
                  </span>
                </button>
              </div>
            </div>

            {/* Blink URL Pill */}
            <div className="mt-3 flex items-center justify-between gap-2 overflow-x-auto rounded-lg border border-slate-800 bg-[#070b11] px-3 py-2 font-mono text-[11px] text-cyan-300">
              <span className="truncate">{data.blinkUrl}</span>
              <a
                href={`/api/actions/guard?mint=${encodeURIComponent(data.token.mint)}&maxSlippagePct=${data.maxSlippagePct}`}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 text-slate-400 hover:text-emerald-300"
                title="Open Blink JSON in new tab"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            {blinkError && (
              <div className="mt-3 rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                {blinkError}
              </div>
            )}

            {/* Rendered Blink Card Preview */}
            {blinkPayload && (
              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-700/80 bg-[#070b11] p-4 shadow-lg">
                  <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <span>Solana Blink Interactive Preview</span>
                    <span
                      className={
                        blinkPayload.disabled
                          ? "text-rose-400"
                          : "text-emerald-400"
                      }
                    >
                      {blinkPayload.disabled ? "GATE BLOCKED" : "EXECUTABLE"}
                    </span>
                  </div>
                  <div className="flex items-start gap-3">
                    {blinkPayload.icon && (
                      <img
                        src={blinkPayload.icon}
                        alt="Blink icon"
                        className="h-12 w-12 rounded-xl border border-slate-700 bg-slate-900 object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-bold text-slate-100">
                        {blinkPayload.title || "TailGuard Risk-Gated Swap"}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">
                        {blinkPayload.description}
                      </p>
                    </div>
                  </div>

                  {blinkPayload.error?.message && (
                    <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                      {blinkPayload.error.message}
                    </div>
                  )}

                  {blinkPayload.links?.actions &&
                    blinkPayload.links.actions.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {blinkPayload.links.actions.map((act, idx) => (
                          <span
                            key={idx}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                              blinkPayload.disabled
                                ? "border-slate-800 bg-slate-900 text-slate-500"
                                : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                            }`}
                          >
                            {act.label}
                          </span>
                        ))}
                      </div>
                    )}
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#070b11] p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      GET /api/actions/guard Response
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowRawBlinkJson((p) => !p)}
                      className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300"
                    >
                      {showRawBlinkJson ? "Collapse JSON" : "Expand JSON"}
                    </button>
                  </div>
                  <pre
                    className={`overflow-x-auto font-mono text-[11px] leading-relaxed text-slate-300 ${
                      showRawBlinkJson ? "max-h-96" : "max-h-40"
                    }`}
                  >
                    {JSON.stringify(blinkPayload, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </div>

          {/* Underlying CoinGecko DEX Pools Table */}
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0d131d]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Underlying CoinGecko Solana DEX Pools ({data.pools.length})
                </h3>
                <p className="text-[11px] text-slate-400">
                  Aggregated reserve depth across indexed Solana liquidity pools
                </p>
              </div>
              <a
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:underline"
              >
                <span>Data by CoinGecko API</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0a0f18] text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-2.5">Pool</th>
                    <th className="px-3 py-2.5">DEX</th>
                    <th className="px-3 py-2.5 text-right">Liquidity (TVL)</th>
                    <th className="px-3 py-2.5 text-right">24h Volume</th>
                    <th className="px-3 py-2.5 text-right">24h Buys / Sells</th>
                    <th className="px-4 py-2.5 text-right">Pool Age</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {data.pools.map((pool) => (
                    <tr
                      key={pool.poolAddress}
                      className="transition hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-200">
                          {pool.name}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {shortAddress(pool.poolAddress, 6)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          {pool.dexName}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium text-slate-100">
                        {formatUsd(pool.reserveUsd, true)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                        {formatUsd(pool.volume24hUsd, true)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        <span className="text-emerald-400">
                          {pool.buys24h.toLocaleString("en-US")}
                        </span>
                        <span className="mx-1 text-slate-600">/</span>
                        <span className="text-rose-400">
                          {pool.sells24h.toLocaleString("en-US")}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-400">
                        {pool.poolAgeDays !== null
                          ? `${formatNumber(pool.poolAgeDays, 0)}d`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Expandable "Verify the Math" Audit Drawer */}
          <div className="rounded-xl border border-slate-800 bg-[#0d131d]">
            <button
              type="button"
              onClick={() => setMathOpen((prev) => !prev)}
              className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-slate-800/30"
            >
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-cyan-400" />
                <span className="text-sm font-semibold text-slate-100">
                  Verify the Math · Quantitative Audit Drawer
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                <span>{mathOpen ? "Hide Formulas" : "Inspect Formulas"}</span>
                {mathOpen ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </span>
            </button>

            {mathOpen && (
              <div className="space-y-3 border-t border-slate-800 p-4 text-xs">
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-[#070b11] p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Execution Slippage Model
                    </div>
                    <code className="mt-1 block font-mono text-[11px] text-emerald-300">
                      {data.mathAudit.slippageFormula}
                    </code>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#070b11] p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Max Safe Ticket Inversion
                    </div>
                    <code className="mt-1 block font-mono text-[11px] text-cyan-300">
                      {data.mathAudit.maxSafeSizeFormula}
                    </code>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#070b11] p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Historical Value-at-Risk (VaR)
                    </div>
                    <code className="mt-1 block font-mono text-[11px] text-amber-300">
                      {data.mathAudit.varFormula}
                    </code>
                  </div>
                  <div className="rounded-lg border border-slate-800 bg-[#070b11] p-3">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Expected Shortfall (CVaR)
                    </div>
                    <code className="mt-1 block font-mono text-[11px] text-rose-300">
                      {data.mathAudit.cvarFormula}
                    </code>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-800 bg-[#070b11] p-3 font-mono text-[11px] text-slate-300 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <span className="block text-[10px] text-slate-500">
                      Primary Pool Address
                    </span>
                    <span className="break-all">
                      {data.mathAudit.primaryPoolAddress
                        ? shortAddress(data.mathAudit.primaryPoolAddress, 8)
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-500">
                      SOL Benchmark Pool
                    </span>
                    <span className="break-all">
                      {data.mathAudit.solBenchmarkPoolAddress
                        ? shortAddress(
                            data.mathAudit.solBenchmarkPoolAddress,
                            8
                          )
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-500">
                      Hourly OHLCV Candles
                    </span>
                    <span className="tabular-nums">
                      {data.mathAudit.candleCount}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-500">
                      Observed CoinGecko Pools
                    </span>
                    <span className="tabular-nums">
                      {data.mathAudit.observedPoolCount}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
