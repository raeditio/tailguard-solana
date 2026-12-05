import type { RiskVerdict } from "./types";

export function formatUsd(value: number | null | undefined, compact = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (compact) {
    if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  }
  if (abs === 0) return "$0.00";
  if (abs < 0.0001) return `$${value.toExponential(2)}`;
  if (abs < 0.01) return `$${value.toFixed(6)}`;
  if (abs < 1) return `$${value.toFixed(4)}`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: abs >= 1000 ? 0 : 2,
  }).format(value);
}

export function formatPct(
  value: number | null | undefined,
  decimals = 2,
  signed = false
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const prefix = signed && value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(decimals)}%`;
}

export function formatNumber(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: decimals,
  }).format(value);
}

export function shortAddress(address: string, chars = 4): string {
  if (!address || address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}

export function verdictBadgeClasses(verdict: RiskVerdict): string {
  switch (verdict) {
    case "PASS":
      return "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40";
    case "CAUTION":
      return "bg-amber-500/15 text-amber-300 border border-amber-500/40";
    case "BLOCK":
      return "bg-rose-500/15 text-rose-300 border border-rose-500/40";
  }
}

export function scoreColorClass(score: number): string {
  if (score < 35) return "text-emerald-400";
  if (score < 60) return "text-amber-400";
  return "text-rose-400";
}

export function scoreBarClass(score: number): string {
  if (score < 35) return "bg-emerald-500";
  if (score < 60) return "bg-amber-500";
  return "bg-rose-500";
}
