"use client";

import { type MouseEvent as ReactMouseEvent, useMemo, useState } from "react";
import { formatPct, formatUsd } from "@/lib/format";
import type { ExecutionSlippagePoint, OhlcvCandle } from "@/lib/types";

/* -------------------------------------------------------------------------- */
/*  1. PriceOhlcvChart                                                        */
/* -------------------------------------------------------------------------- */

export interface PriceOhlcvChartProps {
  candles: OhlcvCandle[];
  symbol: string;
  maxDrawdownPeakTs?: number | null;
  maxDrawdownTroughTs?: number | null;
  maxDrawdownPct?: number | null;
}

function formatCandleTime(tsSeconds: number): string {
  const d = new Date(tsSeconds * 1000);
  const month = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const day = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${month} ${day} ${hh}:${mm} UTC`;
}

export function PriceOhlcvChart({
  candles,
  symbol,
  maxDrawdownPeakTs,
  maxDrawdownTroughTs,
  maxDrawdownPct,
}: PriceOhlcvChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const sorted = useMemo(
    () => [...candles].sort((a, b) => a.timestamp - b.timestamp),
    [candles]
  );

  const geometry = useMemo(() => {
    if (sorted.length < 2) return null;

    const width = 640;
    const height = 240;
    const padLeft = 10;
    const padRight = 68;
    const padTop = 18;
    const padBottom = 26;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    let minPrice = Infinity;
    let maxPrice = -Infinity;
    let maxVol = 0;

    for (const c of sorted) {
      if (c.low < minPrice) minPrice = c.low;
      if (c.high > maxPrice) maxPrice = c.high;
      if (c.close < minPrice) minPrice = c.close;
      if (c.close > maxPrice) maxPrice = c.close;
      if (c.volume > maxVol) maxVol = c.volume;
    }

    if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice)) return null;
    const rawSpan = maxPrice - minPrice;
    const span = rawSpan > 0 ? rawSpan : Math.max(maxPrice * 0.05, 1e-8);
    const yMin = minPrice - span * 0.08;
    const yMax = maxPrice + span * 0.08;

    const xOf = (idx: number) =>
      padLeft + (idx / (sorted.length - 1)) * plotW;
    const yOf = (price: number) =>
      padTop + (1 - (price - yMin) / (yMax - yMin)) * plotH;

    const linePoints = sorted.map((c, i) => ({
      x: xOf(i),
      y: yOf(c.close),
      candle: c,
    }));

    const linePath = linePoints
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(" ");

    const baselineY = padTop + plotH;
    const areaPath = `${linePath} L${linePoints[linePoints.length - 1].x.toFixed(2)},${baselineY.toFixed(2)} L${linePoints[0].x.toFixed(2)},${baselineY.toFixed(2)} Z`;

    // Resolve peak-to-trough max drawdown indices
    let peakIdx = -1;
    let troughIdx = -1;
    if (maxDrawdownPeakTs && maxDrawdownTroughTs) {
      peakIdx = sorted.findIndex((c) => c.timestamp === maxDrawdownPeakTs);
      troughIdx = sorted.findIndex((c) => c.timestamp === maxDrawdownTroughTs);
    }
    if (peakIdx < 0 || troughIdx < 0 || troughIdx <= peakIdx) {
      let runningPeak = sorted[0].close;
      let runningPeakIdx = 0;
      let bestDd = 0;
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].close > runningPeak) {
          runningPeak = sorted[i].close;
          runningPeakIdx = i;
        }
        const dd =
          runningPeak > 0 ? (runningPeak - sorted[i].close) / runningPeak : 0;
        if (dd > bestDd) {
          bestDd = dd;
          peakIdx = runningPeakIdx;
          troughIdx = i;
        }
      }
    }

    const computedDdPct =
      maxDrawdownPct !== undefined && maxDrawdownPct !== null
        ? maxDrawdownPct
        : peakIdx >= 0 && troughIdx > peakIdx && sorted[peakIdx].close > 0
          ? ((sorted[peakIdx].close - sorted[troughIdx].close) /
              sorted[peakIdx].close) *
            100
          : 0;

    const netPositive = sorted[sorted.length - 1].close >= sorted[0].close;

    const yTicks = [
      { value: maxPrice, y: yOf(maxPrice), label: formatUsd(maxPrice) },
      {
        value: (maxPrice + minPrice) / 2,
        y: yOf((maxPrice + minPrice) / 2),
        label: formatUsd((maxPrice + minPrice) / 2),
      },
      { value: minPrice, y: yOf(minPrice), label: formatUsd(minPrice) },
    ];

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      baselineY,
      minPrice,
      maxPrice,
      maxVol,
      linePoints,
      linePath,
      areaPath,
      peakIdx,
      troughIdx,
      computedDdPct,
      netPositive,
      yTicks,
    };
  }, [sorted, maxDrawdownPeakTs, maxDrawdownTroughTs, maxDrawdownPct]);

  if (!geometry) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-800 bg-[#0d131d] text-xs text-slate-500">
        Insufficient CoinGecko OHLCV candle history for {symbol}.
      </div>
    );
  }

  const activePoint =
    hoverIdx !== null && geometry.linePoints[hoverIdx]
      ? geometry.linePoints[hoverIdx]
      : geometry.linePoints[geometry.linePoints.length - 1];

  const strokeColor = geometry.netPositive ? "#10b981" : "#f43f5e";
  const gradientId = `ohlcv-grad-${symbol.replace(/[^a-zA-Z0-9]/g, "")}`;

  const handleMouseMove = (e: ReactMouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * geometry.width;
    const clamped = Math.max(
      geometry.padLeft,
      Math.min(geometry.padLeft + geometry.plotW, relX)
    );
    const ratio = (clamped - geometry.padLeft) / geometry.plotW;
    const idx = Math.round(ratio * (sorted.length - 1));
    setHoverIdx(Math.max(0, Math.min(sorted.length - 1, idx)));
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            {symbol} · 7D Hourly Price &amp; Drawdown
          </h3>
          <p className="text-[11px] text-slate-400">
            {sorted.length} candles via CoinGecko Onchain OHLCV
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
          <span className="text-slate-400">
            H:{" "}
            <strong className="text-emerald-300">
              {formatUsd(geometry.maxPrice)}
            </strong>
          </span>
          <span className="text-slate-400">
            L:{" "}
            <strong className="text-rose-300">
              {formatUsd(geometry.minPrice)}
            </strong>
          </span>
          {geometry.computedDdPct > 0 && (
            <span className="rounded border border-rose-500/35 bg-rose-500/10 px-1.5 py-0.5 font-medium text-rose-300">
              Max DD -{geometry.computedDdPct.toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {/* Live readout strip */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#070b11] px-3 py-1.5 text-[11px] tabular-nums">
        <span className="font-mono text-slate-400">
          {formatCandleTime(activePoint.candle.timestamp)}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-400">
            C:{" "}
            <strong className="text-slate-100">
              {formatUsd(activePoint.candle.close)}
            </strong>
          </span>
          <span className="text-slate-400">
            H:{" "}
            <span className="text-slate-300">
              {formatUsd(activePoint.candle.high)}
            </span>
          </span>
          <span className="text-slate-400">
            L:{" "}
            <span className="text-slate-300">
              {formatUsd(activePoint.candle.low)}
            </span>
          </span>
          <span className="text-slate-400">
            Vol:{" "}
            <span className="text-cyan-300">
              {formatUsd(activePoint.candle.volume, true)}
            </span>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        className="h-56 w-full select-none"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label={`${symbol} 7-day price chart`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines + price labels */}
        {geometry.yTicks.map((tick, idx) => (
          <g key={idx}>
            <line
              x1={geometry.padLeft}
              y1={tick.y}
              x2={geometry.padLeft + geometry.plotW}
              y2={tick.y}
              stroke="#1e293b"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <text
              x={geometry.padLeft + geometry.plotW + 6}
              y={tick.y + 3.5}
              fill="#94a3b8"
              fontSize="10"
              className="font-mono tabular-nums"
            >
              {tick.label}
            </text>
          </g>
        ))}

        {/* Peak-to-trough max drawdown shaded window */}
        {geometry.peakIdx >= 0 &&
          geometry.troughIdx > geometry.peakIdx &&
          geometry.computedDdPct >= 1 && (
            <g>
              <rect
                x={geometry.linePoints[geometry.peakIdx].x}
                y={geometry.padTop}
                width={Math.max(
                  2,
                  geometry.linePoints[geometry.troughIdx].x -
                    geometry.linePoints[geometry.peakIdx].x
                )}
                height={geometry.plotH}
                fill="rgba(244, 63, 94, 0.12)"
              />
              <line
                x1={geometry.linePoints[geometry.peakIdx].x}
                y1={geometry.padTop}
                x2={geometry.linePoints[geometry.peakIdx].x}
                y2={geometry.baselineY}
                stroke="rgba(244, 63, 94, 0.45)"
                strokeDasharray="2 2"
                strokeWidth="1"
              />
              <line
                x1={geometry.linePoints[geometry.troughIdx].x}
                y1={geometry.padTop}
                x2={geometry.linePoints[geometry.troughIdx].x}
                y2={geometry.baselineY}
                stroke="rgba(244, 63, 94, 0.45)"
                strokeDasharray="2 2"
                strokeWidth="1"
              />
            </g>
          )}

        {/* Volume bars at bottom */}
        {geometry.maxVol > 0 &&
          geometry.linePoints.map((p, i) => {
            const barH = Math.max(
              1,
              (p.candle.volume / geometry.maxVol) * (geometry.plotH * 0.2)
            );
            const barW = Math.max(1.2, geometry.plotW / sorted.length - 0.8);
            return (
              <rect
                key={i}
                x={p.x - barW / 2}
                y={geometry.baselineY - barH}
                width={barW}
                height={barH}
                fill={
                  hoverIdx === i
                    ? "rgba(56, 189, 248, 0.55)"
                    : "rgba(51, 65, 85, 0.45)"
                }
              />
            );
          })}

        {/* Area & close-price line */}
        <path d={geometry.areaPath} fill={`url(#${gradientId})`} />
        <path
          d={geometry.linePath}
          fill="none"
          stroke={strokeColor}
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* Hover crosshair */}
        {hoverIdx !== null && (
          <g>
            <line
              x1={activePoint.x}
              y1={geometry.padTop}
              x2={activePoint.x}
              y2={geometry.baselineY}
              stroke="#64748b"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4"
              fill={strokeColor}
              stroke="#070b11"
              strokeWidth="2"
            />
          </g>
        )}

        {/* Start / Mid / End time labels */}
        <text
          x={geometry.padLeft}
          y={geometry.height - 6}
          fill="#64748b"
          fontSize="10"
          className="font-mono"
        >
          {formatCandleTime(sorted[0].timestamp).slice(0, 12)}
        </text>
        <text
          x={geometry.padLeft + geometry.plotW / 2}
          y={geometry.height - 6}
          textAnchor="middle"
          fill="#64748b"
          fontSize="10"
          className="font-mono"
        >
          {formatCandleTime(
            sorted[Math.floor(sorted.length / 2)].timestamp
          ).slice(0, 12)}
        </text>
        <text
          x={geometry.padLeft + geometry.plotW}
          y={geometry.height - 6}
          textAnchor="end"
          fill="#64748b"
          fontSize="10"
          className="font-mono"
        >
          {formatCandleTime(sorted[sorted.length - 1].timestamp).slice(0, 12)}
        </text>
      </svg>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  2. SlippageCurveChart                                                     */
/* -------------------------------------------------------------------------- */

export interface SlippageCurveChartProps {
  curve: ExecutionSlippagePoint[];
  maxSlippagePct: number;
  activeTradeUsd?: number;
  maxSafePositionUsd?: number;
}

export function SlippageCurveChart({
  curve,
  maxSlippagePct,
  activeTradeUsd,
  maxSafePositionUsd,
}: SlippageCurveChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (!curve || curve.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-800 bg-[#0d131d] text-xs text-slate-500">
        No execution slippage curve points available.
      </div>
    );
  }

  const width = 640;
  const height = 240;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const rawMax = Math.max(
    maxSlippagePct * 1.4,
    ...curve.map((p) => p.estimatedSlippagePct)
  );
  const yMax = Math.min(Math.max(rawMax * 1.12, 3), 100);

  const yOf = (val: number) => {
    const clamped = Math.min(val, yMax);
    return padTop + (1 - clamped / yMax) * plotH;
  };

  const guardY = yOf(maxSlippagePct);
  const stepW = plotW / curve.length;
  const barW = Math.min(48, stepW * 0.56);

  const defaultIdx = activeTradeUsd
    ? curve.reduce(
        (bestIdx, pt, idx) =>
          Math.abs(pt.tradeUsd - activeTradeUsd) <
          Math.abs(curve[bestIdx].tradeUsd - activeTradeUsd)
            ? idx
            : bestIdx,
        0
      )
    : Math.min(2, curve.length - 1);

  const activePoint =
    hoveredIdx !== null ? curve[hoveredIdx] : curve[defaultIdx];

  const linePath = curve
    .map((pt, idx) => {
      const cx = padLeft + idx * stepW + stepW / 2;
      const cy = yOf(pt.estimatedSlippagePct);
      return `${idx === 0 ? "M" : "L"}${cx.toFixed(2)},${cy.toFixed(2)}`;
    })
    .join(" ");

  const yGridTicks = [0, yMax * 0.33, yMax * 0.66, yMax];

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Exit Slippage Curve ($1K – $250K)
          </h3>
          <p className="text-[11px] text-slate-400">
            Multi-pool constant-product impact + 25 bps DEX fee
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px] tabular-nums">
          <span className="rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-rose-300">
            Guard: {maxSlippagePct.toFixed(1)}%
          </span>
          {maxSafePositionUsd !== undefined && (
            <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
              Max Safe: {formatUsd(maxSafePositionUsd, true)}
            </span>
          )}
        </div>
      </div>

      {/* Selected / hovered bar telemetry */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#070b11] px-3 py-1.5 text-[11px] tabular-nums">
        <span className="font-semibold text-slate-200">
          Ticket {formatUsd(activePoint.tradeUsd, true)}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-slate-400">
            Slip:{" "}
            <strong
              className={
                activePoint.verdict === "PASS"
                  ? "text-emerald-400"
                  : activePoint.verdict === "CAUTION"
                    ? "text-amber-400"
                    : "text-rose-400"
              }
            >
              {formatPct(activePoint.estimatedSlippagePct)}
            </strong>
          </span>
          <span className="text-slate-400">
            Cost:{" "}
            <span className="text-rose-300">
              -{formatUsd(activePoint.effectivePriceImpactUsd)}
            </span>
          </span>
          <span className="text-slate-400">
            Net:{" "}
            <span className="text-slate-200">
              {formatUsd(activePoint.netProceedsUsd)}
            </span>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-56 w-full select-none"
        role="img"
        aria-label="Execution slippage curve chart"
      >
        {/* Y grid lines */}
        {yGridTicks.map((val, i) => {
          const y = yOf(val);
          return (
            <g key={i}>
              <line
                x1={padLeft}
                y1={y}
                x2={padLeft + plotW}
                y2={y}
                stroke="#1e293b"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3.5}
                textAnchor="end"
                fill="#64748b"
                fontSize="10"
                className="font-mono tabular-nums"
              >
                {val.toFixed(val >= 10 ? 0 : 1)}%
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {curve.map((pt, idx) => {
          const cx = padLeft + idx * stepW + stepW / 2;
          const x = cx - barW / 2;
          const y = yOf(pt.estimatedSlippagePct);
          const barH = Math.max(2, padTop + plotH - y);
          const isActive =
            hoveredIdx !== null ? hoveredIdx === idx : idx === defaultIdx;

          const fill =
            pt.verdict === "PASS"
              ? isActive
                ? "rgba(16, 185, 129, 0.75)"
                : "rgba(16, 185, 129, 0.42)"
              : pt.verdict === "CAUTION"
                ? isActive
                  ? "rgba(245, 158, 11, 0.78)"
                  : "rgba(245, 158, 11, 0.45)"
                : isActive
                  ? "rgba(244, 63, 94, 0.8)"
                  : "rgba(244, 63, 94, 0.45)";

          const stroke =
            pt.verdict === "PASS"
              ? "#34d399"
              : pt.verdict === "CAUTION"
                ? "#fbbf24"
                : "#fb7185";

          return (
            <g
              key={pt.tradeUsd}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* Invisible full-column hit target */}
              <rect
                x={padLeft + idx * stepW}
                y={padTop}
                width={stepW}
                height={plotH + padBottom}
                fill="transparent"
              />
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx="4"
                fill={fill}
                stroke={isActive ? stroke : "transparent"}
                strokeWidth={isActive ? "1.5" : "0"}
              />
              <text
                x={cx}
                y={Math.max(padTop + 10, y - 5)}
                textAnchor="middle"
                fill={isActive ? "#f8fafc" : "#94a3b8"}
                fontSize="10"
                className="font-mono tabular-nums"
              >
                {pt.estimatedSlippagePct.toFixed(1)}%
              </text>
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                fill={isActive ? "#e2e8f0" : "#64748b"}
                fontSize="10"
                className="font-mono tabular-nums"
              >
                {formatUsd(pt.tradeUsd, true)}
              </text>
            </g>
          );
        })}

        {/* Connecting curve overlay */}
        <path
          d={linePath}
          fill="none"
          stroke="rgba(148, 163, 184, 0.55)"
          strokeWidth="1.5"
          strokeLinejoin="round"
          pointerEvents="none"
        />

        {/* Horizontal dashed max slippage guard line */}
        <line
          x1={padLeft}
          y1={guardY}
          x2={padLeft + plotW}
          y2={guardY}
          stroke="#f43f5e"
          strokeDasharray="6 4"
          strokeWidth="1.75"
          pointerEvents="none"
        />
        <rect
          x={padLeft + plotW - 92}
          y={Math.max(padTop, guardY - 17)}
          width="90"
          height="15"
          rx="3"
          fill="#070b11"
          stroke="rgba(244, 63, 94, 0.55)"
          strokeWidth="1"
          pointerEvents="none"
        />
        <text
          x={padLeft + plotW - 47}
          y={Math.max(padTop + 11, guardY - 6)}
          textAnchor="middle"
          fill="#fda4af"
          fontSize="9.5"
          className="font-mono tabular-nums"
          pointerEvents="none"
        >
          GUARD {maxSlippagePct.toFixed(1)}%
        </text>
      </svg>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. CorrelationHeatmap                                                     */
/* -------------------------------------------------------------------------- */

export interface CorrelationHeatmapProps {
  correlationMatrix: {
    symbols: string[];
    mints: string[];
    matrix: number[][];
  };
  onSelectMint?: (mint: string) => void;
}

function correlationCellStyle(value: number, isDiagonal: boolean): {
  bg: string;
  text: string;
} {
  if (isDiagonal) {
    return {
      bg: "rgba(51, 65, 85, 0.55)",
      text: "text-slate-300",
    };
  }

  const clamped = Math.max(-1, Math.min(1, value));
  if (clamped >= 0.75) {
    const alpha = 0.25 + (clamped - 0.75) * 2.0;
    return {
      bg: `rgba(244, 63, 94, ${Math.min(0.72, alpha).toFixed(2)})`,
      text: "text-rose-100",
    };
  }
  if (clamped >= 0.4) {
    const alpha = 0.16 + ((clamped - 0.4) / 0.35) * 0.28;
    return {
      bg: `rgba(245, 158, 11, ${alpha.toFixed(2)})`,
      text: "text-amber-100",
    };
  }
  if (clamped > -0.25) {
    return {
      bg: "rgba(30, 41, 59, 0.55)",
      text: "text-slate-300",
    };
  }
  const alpha = 0.2 + Math.min(1, Math.abs(clamped + 0.25) / 0.75) * 0.45;
  return {
    bg: `rgba(6, 182, 212, ${alpha.toFixed(2)})`,
    text: "text-cyan-100",
  };
}

export function CorrelationHeatmap({
  correlationMatrix,
  onSelectMint,
}: CorrelationHeatmapProps) {
  const { symbols, mints, matrix } = correlationMatrix;

  if (!symbols || symbols.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-800 bg-[#0d131d] p-4 text-center text-xs text-slate-500">
        Need at least 2 positions with overlapping hourly CoinGecko OHLCV
        history to compute pairwise return correlations.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Pairwise Return Correlation Matrix (7D Hourly)
          </h3>
          <p className="text-[11px] text-slate-400">
            Detects hidden co-movement across Solana long-tail holdings
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
          <span className="inline-block h-2.5 w-3 rounded-sm bg-cyan-500/60" />
          <span>-1.0</span>
          <span className="inline-block h-2.5 w-3 rounded-sm bg-slate-700" />
          <span>0.0</span>
          <span className="inline-block h-2.5 w-3 rounded-sm bg-amber-500/50" />
          <span>+0.5</span>
          <span className="inline-block h-2.5 w-3 rounded-sm bg-rose-500/70" />
          <span>+1.0</span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-center text-[11px] tabular-nums">
          <thead>
            <tr>
              <th className="w-20 px-1 py-1 text-left text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Asset
              </th>
              {symbols.map((sym, colIdx) => (
                <th
                  key={`${sym}-col-${colIdx}`}
                  className="px-1.5 py-1 font-mono text-[11px] font-semibold text-slate-300"
                >
                  {onSelectMint && mints[colIdx] ? (
                    <button
                      type="button"
                      onClick={() => onSelectMint(mints[colIdx])}
                      className="transition hover:text-emerald-300"
                      title={`Audit ${sym}`}
                    >
                      {sym.slice(0, 8)}
                    </button>
                  ) : (
                    sym.slice(0, 8)
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {symbols.map((rowSym, rowIdx) => (
              <tr key={`${rowSym}-row-${rowIdx}`}>
                <td className="px-1 py-1 text-left font-mono text-[11px] font-semibold text-slate-300">
                  {onSelectMint && mints[rowIdx] ? (
                    <button
                      type="button"
                      onClick={() => onSelectMint(mints[rowIdx])}
                      className="transition hover:text-emerald-300"
                      title={`Audit ${rowSym}`}
                    >
                      {rowSym.slice(0, 8)}
                    </button>
                  ) : (
                    rowSym.slice(0, 8)
                  )}
                </td>
                {symbols.map((colSym, colIdx) => {
                  const val = matrix[rowIdx]?.[colIdx] ?? 0;
                  const isDiag = rowIdx === colIdx;
                  const style = correlationCellStyle(val, isDiag);
                  const riskHint = isDiag
                    ? "Self-correlation"
                    : val >= 0.75
                      ? "High crash co-movement risk"
                      : val >= 0.4
                        ? "Moderate positive correlation"
                        : val <= -0.25
                          ? "Hedge / negative correlation"
                          : "Low correlation (diversifier)";

                  return (
                    <td
                      key={`${rowIdx}-${colIdx}`}
                      style={{ backgroundColor: style.bg }}
                      title={`${rowSym} vs ${colSym}: ${val.toFixed(2)} — ${riskHint}`}
                      className={`rounded-md px-2 py-2 font-mono font-medium transition hover:ring-1 hover:ring-slate-300/60 ${style.text}`}
                    >
                      {val.toFixed(2)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
