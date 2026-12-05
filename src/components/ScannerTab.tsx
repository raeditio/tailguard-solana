"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  XOctagon,
} from "lucide-react";
import {
  formatNumber,
  formatPct,
  formatUsd,
  scoreBarClass,
  scoreColorClass,
  shortAddress,
  verdictBadgeClasses,
} from "@/lib/format";
import type {
  RiskVerdict,
  ScannerPoolItem,
  ScannerResponse,
} from "@/lib/types";

type DurationOption = "5m" | "1h" | "6h" | "24h";
type VerdictFilter = "ALL" | RiskVerdict;

const DURATIONS: DurationOption[] = ["5m", "1h", "6h", "24h"];
const TICKET_OPTIONS = [
  { label: "$1K", value: 1_000 },
  { label: "$10K", value: 10_000 },
  { label: "$25K", value: 25_000 },
  { label: "$50K", value: 50_000 },
  { label: "$100K", value: 100_000 },
];
const SLIPPAGE_OPTIONS = [1, 2, 5];
const VERDICT_FILTERS: VerdictFilter[] = ["ALL", "PASS", "CAUTION", "BLOCK"];

export interface ScannerTabProps {
  tradeSizeUsd: number;
  maxSlippagePct: number;
  onTradeSizeChange: (val: number) => void;
  onMaxSlippageChange: (val: number) => void;
  onAuditToken: (mint: string) => void;
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function ScannerTab({
  tradeSizeUsd,
  maxSlippagePct,
  onTradeSizeChange,
  onMaxSlippageChange,
  onAuditToken,
}: ScannerTabProps) {
  const [duration, setDuration] = useState<DurationOption>("24h");
  const [verdictFilter, setVerdictFilter] = useState<VerdictFilter>("ALL");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<ScannerResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchScanner = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        duration,
        tradeSizeUsd: String(tradeSizeUsd),
        maxSlippagePct: String(maxSlippagePct),
      });
      const res = await fetch(`/api/scanner?${params.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as ScannerResponse & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `Scanner returned HTTP ${res.status}`);
      }
      setData(json);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to fetch live CoinGecko Solana trending pools."
      );
    } finally {
      setLoading(false);
    }
  }, [duration, tradeSizeUsd, maxSlippagePct]);

  useEffect(() => {
    void fetchScanner();
  }, [fetchScanner]);

  const allItems = useMemo<ScannerPoolItem[]>(
    () => data?.items ?? [],
    [data]
  );

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems.filter((item) => {
      if (verdictFilter !== "ALL" && item.assessment.verdict !== verdictFilter) {
        return false;
      }
      if (!q) return true;
      const base = item.pool.baseToken;
      return (
        base.symbol.toLowerCase().includes(q) ||
        base.name.toLowerCase().includes(q) ||
        base.mint.toLowerCase().includes(q) ||
        item.pool.dexName.toLowerCase().includes(q) ||
        item.pool.name.toLowerCase().includes(q)
      );
    });
  }, [allItems, verdictFilter, query]);

  const kpis = useMemo(() => {
    const total = allItems.length;
    const passing = allItems.filter(
      (i) => i.assessment.verdict === "PASS"
    ).length;
    const caution = allItems.filter(
      (i) => i.assessment.verdict === "CAUTION"
    ).length;
    const blocked = allItems.filter(
      (i) => i.assessment.verdict === "BLOCK"
    ).length;
    const medianSlip = computeMedian(
      allItems.map((i) => i.execution.estimatedSlippagePct)
    );
    return { total, passing, caution, blocked, medianSlip };
  }, [allItems]);

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          {/* Left: Timeframe, Ticket Size, Max Slippage Guard */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Timeframe */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Window
              </span>
              <div className="inline-flex rounded-lg border border-slate-800 bg-[#070b11] p-0.5">
                {DURATIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDuration(d)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      duration === d
                        ? "bg-emerald-500/20 text-emerald-300 shadow-inner"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            {/* Trade Ticket */}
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
                    className={`rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition ${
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

            {/* Max Slippage Guard */}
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
                    className={`rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition ${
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

          {/* Right: Verdict filter, Search, Refresh */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-lg border border-slate-800 bg-[#070b11] p-0.5">
              {VERDICT_FILTERS.map((vf) => (
                <button
                  key={vf}
                  type="button"
                  onClick={() => setVerdictFilter(vf)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    verdictFilter === vf
                      ? vf === "PASS"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : vf === "CAUTION"
                          ? "bg-amber-500/20 text-amber-300"
                          : vf === "BLOCK"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-slate-700 text-slate-100"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {vf}
                </button>
              ))}
            </div>

            <div className="relative min-w-[200px] flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter symbol, mint, DEX..."
                className="w-full rounded-lg border border-slate-800 bg-[#070b11] py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-emerald-500/50 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => void fetchScanner()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/40 hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin text-emerald-400" : ""}`}
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Attribution & Meta strip */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span>
              Evaluating real-time Solana trending DEX pools against a{" "}
              <strong className="text-slate-200 tabular-nums">
                {formatUsd(tradeSizeUsd, true)}
              </strong>{" "}
              exit ticket &amp;{" "}
              <strong className="text-rose-300 tabular-nums">
                {maxSlippagePct}%
              </strong>{" "}
              slippage cap.
            </span>
            {data?.fetchedAt && (
              <span className="font-mono text-[10px] text-slate-500">
                Updated {new Date(data.fetchedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <span>Data by CoinGecko API</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Scanned Long-Tail Pools</span>
            <ShieldCheck className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-100 tabular-nums">
              {loading && !data ? "—" : kpis.total}
            </span>
            <span className="text-xs text-slate-500">
              Solana · {duration} trending
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Passing Risk Gate</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-400 tabular-nums">
              {loading && !data ? "—" : kpis.passing}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {kpis.total > 0
                ? `${Math.round((kpis.passing / kpis.total) * 100)}% executable`
                : "0%"}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Blocked / Illiquid</span>
            <XOctagon className="h-4 w-4 text-rose-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-400 tabular-nums">
              {loading && !data ? "—" : kpis.blocked}
            </span>
            <span className="text-xs text-amber-400/90 tabular-nums">
              + {kpis.caution} caution
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Median Slippage @ {formatUsd(tradeSizeUsd, true)}</span>
            <ShieldAlert className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold tabular-nums ${
                kpis.medianSlip === null
                  ? "text-slate-300"
                  : kpis.medianSlip <= maxSlippagePct
                    ? "text-emerald-400"
                    : "text-rose-400"
              }`}
            >
              {kpis.medianSlip !== null ? formatPct(kpis.medianSlip) : "—"}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              vs {maxSlippagePct.toFixed(1)}% guard
            </span>
          </div>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchScanner()}
            className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1 font-medium hover:bg-rose-500/30"
          >
            Retry
          </button>
        </div>
      )}

      {/* High-Density Risk Table */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0d131d]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0a0f18] text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-4 py-3">Token &amp; DEX</th>
                <th className="px-3 py-3 text-right">Spot / 24h</th>
                <th className="px-3 py-3 text-right">Pool Liquidity</th>
                <th className="px-3 py-3 text-right">
                  Exit Slip @ {formatUsd(tradeSizeUsd, true)}
                </th>
                <th className="px-3 py-3 text-right">Max Safe Ticket</th>
                <th className="px-3 py-3 text-right">FDV / TVL</th>
                <th className="px-3 py-3">24h Buy / Sell Flow</th>
                <th className="px-3 py-3">Tail Risk</th>
                <th className="px-3 py-3 text-center">Gate</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading && !data ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={10} className="px-4 py-3.5">
                      <div className="h-6 w-full rounded bg-slate-800/70" />
                    </td>
                  </tr>
                ))
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-12 text-center text-xs text-slate-500"
                  >
                    No Solana pools match your current filter criteria.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const { pool, execution, assessment } = item;
                  const base = pool.baseToken;
                  const totalTx = execution.buys24h + execution.sells24h;
                  const buyShare =
                    totalTx > 0 ? (execution.buys24h / totalTx) * 100 : 50;
                  const slipBreach =
                    execution.estimatedSlippagePct > maxSlippagePct;

                  return (
                    <tr
                      key={pool.poolAddress}
                      className="group transition hover:bg-slate-800/35"
                    >
                      {/* Token & DEX */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {base.imageUrl ? (
                            <img
                              src={base.imageUrl}
                              alt={base.symbol}
                              className="h-7 w-7 rounded-full border border-slate-700 bg-slate-900 object-cover"
                            />
                          ) : (
                            <div className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-700 bg-slate-800 font-mono text-[10px] font-bold text-slate-300">
                              {base.symbol.slice(0, 3).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-100">
                                {base.symbol}
                              </span>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                                {pool.dexName}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                              <span className="max-w-[130px] truncate">
                                {base.name}
                              </span>
                              <span>·</span>
                              <span className="font-mono text-[10px]">
                                {shortAddress(base.mint, 3)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Spot Price + 24h % */}
                      <td className="px-3 py-3 text-right tabular-nums">
                        <div className="font-mono font-medium text-slate-100">
                          {formatUsd(pool.basePriceUsd)}
                        </div>
                        <div
                          className={`text-[11px] font-medium ${
                            pool.priceChange24hPct >= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
                          }`}
                        >
                          {formatPct(pool.priceChange24hPct, 2, true)}
                        </div>
                      </td>

                      {/* Total Pool Liquidity */}
                      <td className="px-3 py-3 text-right tabular-nums">
                        <div className="font-medium text-slate-200">
                          {formatUsd(execution.totalLiquidityUsd, true)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Vol {formatUsd(execution.volume24hUsd, true)}
                        </div>
                      </td>

                      {/* Exit Slippage @ Ticket */}
                      <td className="px-3 py-3 text-right tabular-nums">
                        <span
                          className={`font-mono font-semibold ${
                            slipBreach
                              ? "text-rose-400"
                              : execution.estimatedSlippagePct >
                                  maxSlippagePct * 0.7
                                ? "text-amber-400"
                                : "text-emerald-400"
                          }`}
                        >
                          {formatPct(execution.estimatedSlippagePct)}
                        </span>
                      </td>

                      {/* Max Safe Ticket */}
                      <td className="px-3 py-3 text-right font-mono text-slate-200 tabular-nums">
                        {formatUsd(execution.maxSafePositionUsd, true)}
                      </td>

                      {/* FDV / TVL */}
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        {execution.fdvToLiquidityRatio !== null ? (
                          <span
                            className={
                              execution.fdvToLiquidityRatio > 100
                                ? "text-rose-400"
                                : execution.fdvToLiquidityRatio > 35
                                  ? "text-amber-300"
                                  : "text-slate-300"
                            }
                          >
                            {formatNumber(execution.fdvToLiquidityRatio, 1)}x
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>

                      {/* 24h Buy / Sell Flow bar */}
                      <td className="px-3 py-3">
                        <div className="w-28">
                          <div className="mb-1 flex justify-between text-[10px] tabular-nums">
                            <span className="text-emerald-400">
                              {execution.buys24h.toLocaleString("en-US")} B
                            </span>
                            <span className="text-rose-400">
                              {execution.sells24h.toLocaleString("en-US")} S
                            </span>
                          </div>
                          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-rose-500/40">
                            <div
                              style={{ width: `${Math.min(100, Math.max(0, buyShare))}%` }}
                              className="h-full bg-emerald-400"
                            />
                          </div>
                        </div>
                      </td>

                      {/* Tail Risk Score (0-100 + Grade) */}
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2 tabular-nums">
                          <span
                            className={`w-7 font-mono text-xs font-bold ${scoreColorClass(assessment.overallScore)}`}
                          >
                            {Math.round(assessment.overallScore)}
                          </span>
                          <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                            {assessment.grade}
                          </span>
                          <div className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-800">
                            <div
                              style={{
                                width: `${Math.min(100, Math.max(4, assessment.overallScore))}%`,
                              }}
                              className={`h-full ${scoreBarClass(assessment.overallScore)}`}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Risk Gate Verdict */}
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${verdictBadgeClasses(assessment.verdict)}`}
                        >
                          {assessment.verdict}
                        </span>
                      </td>

                      {/* Audit Button */}
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onAuditToken(base.mint)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-emerald-500/60 hover:bg-emerald-500/15 hover:text-emerald-200"
                        >
                          <span>Audit</span>
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
