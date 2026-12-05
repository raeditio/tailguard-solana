"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Flame,
  PieChart,
  Plus,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  Trash2,
  Wallet,
  XOctagon,
} from "lucide-react";
import { CorrelationHeatmap } from "@/components/Charts";
import {
  formatNumber,
  formatPct,
  formatUsd,
  scoreBarClass,
  scoreColorClass,
  shortAddress,
  verdictBadgeClasses,
} from "@/lib/format";
import type { PortfolioRiskResponse, WalletHoldingInput } from "@/lib/types";

const KNOWN_TOKENS: Array<{ symbol: string; name: string; mint: string }> = [
  {
    symbol: "SOL",
    name: "Wrapped SOL",
    mint: "So11111111111111111111111111111111111111112",
  },
  {
    symbol: "JUP",
    name: "Jupiter",
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
  },
  {
    symbol: "BONK",
    name: "Bonk",
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
  },
  {
    symbol: "WIF",
    name: "dogwifhat",
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
  },
  {
    symbol: "RAY",
    name: "Raydium",
    mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
  },
  {
    symbol: "PYTH",
    name: "Pyth Network",
    mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
  },
  {
    symbol: "JTO",
    name: "Jito",
    mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
  },
  {
    symbol: "POPCAT",
    name: "Popcat",
    mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
  },
  {
    symbol: "PENGU",
    name: "Pudgy Penguins",
    mint: "2zMMhcVQEXDtdECLnfKX759f3c3hB4K2kG62aL5f26p",
  },
];

interface PublicWalletPreset {
  label: string;
  description: string;
  address: string;
}

const PUBLIC_WALLET_PRESETS: PublicWalletPreset[] = [
  {
    label: "Toly Public Wallet",
    description: "Anatoly Yakovenko public Solana address",
    address: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY",
  },
  {
    label: "Solana Foundation",
    description: "Public Solana Foundation treasury wallet",
    address: "GThUX1Atko4tqhN2NaiTazWSeFWMuiUiswQrunPiLaEZ",
  },
  {
    label: "Solana Ecosystem Dev",
    description: "Public active SPL demo wallet",
    address: "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg",
  },
];

interface DemoPortfolioPreset {
  id: string;
  label: string;
  subtitle: string;
  holdings: WalletHoldingInput[];
}

const DEMO_PORTFOLIO_PRESETS: DemoPortfolioPreset[] = [
  {
    id: "memecoin-desk",
    label: "High-Beta Memecoin Desk",
    subtitle: "WIF · BONK · POPCAT · PENGU · SOL",
    holdings: [
      {
        mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
        symbol: "WIF",
        uiAmount: 18000,
      },
      {
        mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
        symbol: "BONK",
        uiAmount: 1200000000,
      },
      {
        mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
        symbol: "POPCAT",
        uiAmount: 35000,
      },
      {
        mint: "2zMMhcVQEXDtdECLnfKX759f3c3hB4K2kG62aL5f26p",
        symbol: "PENGU",
        uiAmount: 650000,
      },
      {
        mint: "So11111111111111111111111111111111111111112",
        symbol: "SOL",
        uiAmount: 55,
      },
    ],
  },
  {
    id: "defi-core",
    label: "Solana DeFi Core + Long Tail",
    subtitle: "SOL · JUP · RAY · PYTH · JTO",
    holdings: [
      {
        mint: "So11111111111111111111111111111111111111112",
        symbol: "SOL",
        uiAmount: 140,
      },
      {
        mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
        symbol: "JUP",
        uiAmount: 28000,
      },
      {
        mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
        symbol: "RAY",
        uiAmount: 4200,
      },
      {
        mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
        symbol: "PYTH",
        uiAmount: 45000,
      },
      {
        mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
        symbol: "JTO",
        uiAmount: 4500,
      },
    ],
  },
  {
    id: "concentrated-micro",
    label: "Concentrated Micro-Cap",
    subtitle: "POPCAT · WIF · PENGU (High Concentration)",
    holdings: [
      {
        mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
        symbol: "POPCAT",
        uiAmount: 120000,
      },
      {
        mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
        symbol: "WIF",
        uiAmount: 45000,
      },
      {
        mint: "2zMMhcVQEXDtdECLnfKX759f3c3hB4K2kG62aL5f26p",
        symbol: "PENGU",
        uiAmount: 1800000,
      },
    ],
  },
];

interface EditableRow {
  id: string;
  mint: string;
  symbol: string;
  amountText: string;
}

function holdingsToRows(holdings: WalletHoldingInput[]): EditableRow[] {
  return holdings.map((h, i) => ({
    id: `row-${i}-${h.mint.slice(0, 6)}`,
    mint: h.mint,
    symbol: h.symbol ?? "",
    amountText: String(h.uiAmount),
  }));
}

export interface PortfolioTabProps {
  connectedAddress: string | null;
  maxSlippagePct: number;
  onInspectMint: (mint: string) => void;
  autoScanTrigger?: number;
}

export function PortfolioTab({
  connectedAddress,
  maxSlippagePct,
  onInspectMint,
  autoScanTrigger = 0,
}: PortfolioTabProps) {
  const [mode, setMode] = useState<"wallet" | "custom">("custom");
  const [walletInput, setWalletInput] = useState<string>(
    connectedAddress ?? ""
  );
  const [rows, setRows] = useState<EditableRow[]>(() =>
    holdingsToRows(DEMO_PORTFOLIO_PRESETS[0].holdings)
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(
    DEMO_PORTFOLIO_PRESETS[0].id
  );
  const [data, setData] = useState<PortfolioRiskResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const hasAutoLoaded = useRef(false);

  const runPortfolioAnalysis = useCallback(
    async (payload: {
      walletAddress?: string;
      customHoldings?: WalletHoldingInput[];
    }) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/portfolio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            maxSlippagePct,
          }),
        });
        const json = (await res.json()) as PortfolioRiskResponse & {
          error?: string;
        };
        if (!res.ok) {
          throw new Error(
            json.error || `Portfolio stress engine returned HTTP ${res.status}`
          );
        }
        setData(json);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to run Solana portfolio stress analysis."
        );
      } finally {
        setLoading(false);
      }
    },
    [maxSlippagePct]
  );

  // Auto-fill wallet input when user connects Phantom/Solflare
  useEffect(() => {
    if (connectedAddress) {
      setWalletInput(connectedAddress);
    }
  }, [connectedAddress]);

  // Trigger wallet scan if user clicked "Scan" on WalletButton
  useEffect(() => {
    if (autoScanTrigger > 0 && connectedAddress) {
      setMode("wallet");
      setWalletInput(connectedAddress);
      hasAutoLoaded.current = true;
      void runPortfolioAnalysis({ walletAddress: connectedAddress });
    }
  }, [autoScanTrigger, connectedAddress, runPortfolioAnalysis]);

  // Initial default stress test load for immediate interactive experience
  useEffect(() => {
    if (hasAutoLoaded.current) return;
    hasAutoLoaded.current = true;
    if (connectedAddress) {
      setMode("wallet");
      setWalletInput(connectedAddress);
      void runPortfolioAnalysis({ walletAddress: connectedAddress });
    } else {
      void runPortfolioAnalysis({
        customHoldings: DEMO_PORTFOLIO_PRESETS[0].holdings,
      });
    }
  }, [connectedAddress, runPortfolioAnalysis]);

  const handleWalletScanSubmit = (e: FormEvent) => {
    e.preventDefault();
    const addr = walletInput.trim();
    if (!addr) {
      setError("Enter a valid Solana wallet address to scan.");
      return;
    }
    void runPortfolioAnalysis({ walletAddress: addr });
  };

  const handleSelectPublicWallet = (address: string) => {
    setMode("wallet");
    setWalletInput(address);
    void runPortfolioAnalysis({ walletAddress: address });
  };

  const handleSelectDemoPreset = (preset: DemoPortfolioPreset) => {
    setMode("custom");
    setActivePresetId(preset.id);
    setRows(holdingsToRows(preset.holdings));
    void runPortfolioAnalysis({ customHoldings: preset.holdings });
  };

  const handleAddRow = () => {
    setActivePresetId(null);
    setRows((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        mint: KNOWN_TOKENS[1].mint,
        symbol: KNOWN_TOKENS[1].symbol,
        amountText: "1000",
      },
    ]);
  };

  const handleRemoveRow = (id: string) => {
    setActivePresetId(null);
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleUpdateRow = (
    id: string,
    field: "mint" | "symbol" | "amountText",
    value: string
  ) => {
    setActivePresetId(null);
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        if (field === "mint") {
          const matched = KNOWN_TOKENS.find((t) => t.mint === value.trim());
          return {
            ...r,
            mint: value,
            symbol: matched ? matched.symbol : r.symbol,
          };
        }
        return { ...r, [field]: value };
      })
    );
  };

  const handleRunCustomStress = (e: FormEvent) => {
    e.preventDefault();
    const customHoldings: WalletHoldingInput[] = rows
      .map((r) => ({
        mint: r.mint.trim(),
        symbol: r.symbol.trim() || undefined,
        uiAmount: Number(r.amountText),
      }))
      .filter((h) => h.mint.length >= 32 && Number.isFinite(h.uiAmount) && h.uiAmount > 0);

    if (customHoldings.length === 0) {
      setError("Add at least one valid Solana token mint and positive amount.");
      return;
    }
    void runPortfolioAnalysis({ customHoldings });
  };

  const riskContributionRows = data
    ? [...data.positions].sort(
        (a, b) =>
          (b.riskContributionPct ?? b.weightPct) -
          (a.riskContributionPct ?? a.weightPct)
      )
    : [];

  return (
    <div className="space-y-5">
      {/* Mode Switcher + Input Panel */}
      <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex rounded-lg border border-slate-800 bg-[#070b11] p-1">
            <button
              type="button"
              onClick={() => setMode("wallet")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                mode === "wallet"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Wallet className="h-3.5 w-3.5" />
              <span>Live Solana Wallet Scan</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("custom")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                mode === "custom"
                  ? "bg-cyan-500/20 text-cyan-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Briefcase className="h-3.5 w-3.5" />
              <span>Custom / Demo Stress Portfolios</span>
            </button>
          </div>

          <span className="text-[11px] text-slate-400">
            Active Slippage Guard:{" "}
            <strong className="font-mono text-rose-300 tabular-nums">
              {maxSlippagePct}%
            </strong>
          </span>
        </div>

        {/* Mode 1: Live Solana Wallet Scan */}
        {mode === "wallet" && (
          <div className="space-y-3">
            <form
              onSubmit={handleWalletScanSubmit}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={walletInput}
                onChange={(e) => setWalletInput(e.target.value)}
                placeholder="Paste Solana wallet address (scans live SOL + SPL + Token-2022 balances)..."
                className="flex-1 rounded-lg border border-slate-800 bg-[#070b11] px-3.5 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/50 focus:outline-none"
              />
              {connectedAddress && walletInput !== connectedAddress && (
                <button
                  type="button"
                  onClick={() => {
                    setWalletInput(connectedAddress);
                    void runPortfolioAnalysis({
                      walletAddress: connectedAddress,
                    });
                  }}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  Use Connected ({shortAddress(connectedAddress, 4)})
                </button>
              )}
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {loading ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ScanSearch className="h-3.5 w-3.5" />
                )}
                <span>Scan Mainnet Wallet</span>
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-medium text-slate-500">
                Public Mainnet Wallets:
              </span>
              {PUBLIC_WALLET_PRESETS.map((wp) => (
                <button
                  key={wp.address}
                  type="button"
                  onClick={() => handleSelectPublicWallet(wp.address)}
                  disabled={loading}
                  title={`${wp.description} (${wp.address})`}
                  className="rounded-lg border border-slate-800 bg-[#070b11] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-200 disabled:opacity-50"
                >
                  {wp.label}{" "}
                  <span className="font-mono text-[10px] text-slate-500">
                    ({shortAddress(wp.address, 3)})
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mode 2: Custom / Demo Stress Portfolios */}
        {mode === "custom" && (
          <div className="space-y-4">
            {/* 1-Click Presets */}
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {DEMO_PORTFOLIO_PRESETS.map((preset) => {
                const isSelected = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectDemoPreset(preset)}
                    disabled={loading}
                    className={`rounded-lg border p-3 text-left transition ${
                      isSelected
                        ? "border-cyan-500/60 bg-cyan-500/10"
                        : "border-slate-800 bg-[#070b11] hover:border-slate-600"
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-100">
                      {preset.label}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                      {preset.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Editable Positions Form */}
            <form onSubmit={handleRunCustomStress} className="space-y-2.5">
              <div className="space-y-2">
                {rows.map((row) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-3">
                      <select
                        value={
                          KNOWN_TOKENS.some((t) => t.mint === row.mint)
                            ? row.mint
                            : ""
                        }
                        onChange={(e) => {
                          if (e.target.value) {
                            handleUpdateRow(row.id, "mint", e.target.value);
                          }
                        }}
                        className="w-full rounded-lg border border-slate-800 bg-[#070b11] px-2.5 py-2 text-xs text-slate-200 focus:border-cyan-500/50 focus:outline-none"
                      >
                        <option value="">Custom Mint...</option>
                        {KNOWN_TOKENS.map((tok) => (
                          <option key={tok.mint} value={tok.mint}>
                            {tok.symbol} — {tok.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-5">
                      <input
                        type="text"
                        value={row.mint}
                        onChange={(e) =>
                          handleUpdateRow(row.id, "mint", e.target.value)
                        }
                        placeholder="Solana SPL mint address"
                        className="w-full rounded-lg border border-slate-800 bg-[#070b11] px-3 py-2 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-cyan-500/50 focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.amountText}
                        onChange={(e) =>
                          handleUpdateRow(row.id, "amountText", e.target.value)
                        }
                        placeholder="Token amount"
                        className="w-full rounded-lg border border-slate-800 bg-[#070b11] px-3 py-2 font-mono text-xs text-slate-100 tabular-nums placeholder:text-slate-500 focus:border-cyan-500/50 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.id)}
                        disabled={rows.length <= 1}
                        title="Remove position"
                        className="rounded-lg border border-slate-800 bg-[#070b11] p-2 text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleAddRow}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070b11] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Token Row</span>
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
                >
                  {loading ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Flame className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {loading
                      ? "Running Stress Engine..."
                      : "Run Live Stress Analysis"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Error Banner */}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !data && (
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-xl border border-slate-800 bg-[#0d131d]" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-xl border border-slate-800 bg-[#0d131d]"
              />
            ))}
          </div>
          <div className="h-56 animate-pulse rounded-xl border border-slate-800 bg-[#0d131d]" />
        </div>
      )}

      {/* Results */}
      {data && (
        <>
          {/* Portfolio Verdict Banner */}
          <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                    {data.source === "wallet"
                      ? "Live Solana Mainnet RPC"
                      : "Custom Stress Basket"}
                  </span>
                  {data.walletAddress && (
                    <span className="font-mono text-xs text-slate-300">
                      {shortAddress(data.walletAddress, 6)}
                    </span>
                  )}
                  <span className="text-[11px] text-slate-500">
                    {data.positions.length} priced positions · CoinGecko Onchain
                    Data
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  Liquidity-adjusted liquidation &amp; covariance tail risk
                  report computed at{" "}
                  {new Date(data.fetchedAt).toLocaleTimeString()}.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <div className="rounded-lg border border-slate-800 bg-[#070b11] px-3 py-1.5 text-right tabular-nums">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">
                    Portfolio Risk Score
                  </div>
                  <div
                    className={`font-mono text-lg font-bold ${scoreColorClass(data.overallRiskScore)}`}
                  >
                    {Math.round(data.overallRiskScore)}
                    <span className="text-xs text-slate-500">/100</span>
                  </div>
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold tracking-wide ${verdictBadgeClasses(data.overallVerdict)}`}
                >
                  {data.overallVerdict === "PASS" ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : data.overallVerdict === "CAUTION" ? (
                    <ShieldAlert className="h-4 w-4" />
                  ) : (
                    <XOctagon className="h-4 w-4" />
                  )}
                  <span>VERDICT: {data.overallVerdict}</span>
                </div>
              </div>
            </div>

            {data.warnings.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
                <ul className="list-disc space-y-1 pl-4">
                  {data.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {/* Card 1: Gross MtM vs Liquidity-Adjusted Net Exit */}
            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Liquidity-Adjusted Net Exit</span>
                <Briefcase className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-100 tabular-nums">
                {formatUsd(data.totalNetLiquidationValueUsd)}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px] tabular-nums">
                <span className="text-slate-400">
                  Gross MtM:{" "}
                  <strong className="text-slate-200">
                    {formatUsd(data.totalGrossValueUsd)}
                  </strong>
                </span>
                <span className="font-mono text-rose-400">
                  -{formatUsd(data.totalExitCostUsd)} (
                  {formatPct(data.weightedExitSlippagePct)})
                </span>
              </div>
            </div>

            {/* Card 2: Portfolio 95% Historical VaR & CVaR */}
            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Portfolio 95% VaR &amp; CVaR (1h)</span>
                <AlertTriangle className="h-4 w-4 text-amber-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                <span className="text-2xl font-bold text-amber-300">
                  {formatPct(data.portfolioVar95Pct)}
                </span>
                <span className="text-xs font-mono text-amber-200/80">
                  ({formatUsd(data.portfolioVar95Usd)})
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span>
                  CVaR95:{" "}
                  <strong className="text-rose-300">
                    {formatPct(data.portfolioCvar95Pct)}
                  </strong>
                </span>
                <span className="font-mono text-rose-300/90">
                  {formatUsd(data.portfolioCvar95Usd)}
                </span>
              </div>
            </div>

            {/* Card 3: Diversification Ratio & Effective Bets */}
            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Diversification &amp; Effective Bets</span>
                <PieChart className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                <span className="text-2xl font-bold text-cyan-300">
                  {data.diversificationRatio !== null
                    ? `${data.diversificationRatio.toFixed(2)}x`
                    : "—"}
                </span>
                <span className="text-xs text-slate-400">
                  1/HHI ={" "}
                  <strong className="text-slate-200">
                    {data.effectiveNumBets.toFixed(2)}
                  </strong>{" "}
                  bets
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span>
                  Port Vol:{" "}
                  <strong className="text-slate-200">
                    {formatPct(data.portfolioVolatilityPct, 0)}
                  </strong>
                </span>
                <span>HHI: {data.hhi.toFixed(2)}</span>
              </div>
            </div>

            {/* Card 4: Portfolio Beta to SOL */}
            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Portfolio Beta to SOL</span>
                <Activity className="h-4 w-4 text-rose-400" />
              </div>
              <div className="mt-2 flex items-baseline gap-2 tabular-nums">
                <span
                  className={`text-2xl font-bold ${
                    (data.portfolioBetaToSol ?? 0) > 1.35
                      ? "text-rose-400"
                      : (data.portfolioBetaToSol ?? 0) > 1.05
                        ? "text-amber-300"
                        : "text-emerald-400"
                  }`}
                >
                  {data.portfolioBetaToSol !== null
                    ? `${data.portfolioBetaToSol.toFixed(2)}β`
                    : "—"}
                </span>
                <span className="text-xs text-slate-500">vs SOL hourly</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span>
                  99% VaR:{" "}
                  <strong className="text-slate-200">
                    {formatPct(data.portfolioVar99Pct)}
                  </strong>
                </span>
                <span>
                  99% CVaR:{" "}
                  <strong className="text-rose-300">
                    {formatPct(data.portfolioCvar99Pct)}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* SOL Crash Stress Test Table */}
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0d131d]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-rose-400" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    SOL Crash &amp; Panic-Liquidity Stress Scenarios
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Combines beta-adjusted mark-to-market drawdown with thin-book
                    exit slippage expansion during SOL tail shocks
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0a0f18] text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-2.5">Stress Scenario</th>
                    <th className="px-3 py-2.5 text-right">SOL Shock</th>
                    <th className="px-3 py-2.5 text-right">
                      Mark-to-Market Loss
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      Panic Exit Haircut
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      Total Stressed Loss
                    </th>
                    <th className="px-4 py-2.5 text-right">
                      Post-Shock Net Value
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {data.stressScenarios.map((sc) => (
                    <tr
                      key={sc.name}
                      className="transition hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3 font-semibold text-slate-100">
                        {sc.name}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-rose-400">
                        {formatPct(sc.solShockPct, 0, true)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-amber-300">
                        -{formatUsd(sc.projectedMarkToMarketLossUsd)}{" "}
                        <span className="text-[10px] text-slate-500">
                          (-{formatPct(sc.projectedMarkToMarketLossPct, 1)})
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-rose-300">
                        -{formatUsd(sc.projectedPanicExitHaircutUsd)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-bold text-rose-400">
                        -{formatUsd(sc.totalStressedLossUsd)}{" "}
                        <span className="text-[10px] font-normal text-rose-300/80">
                          (-{formatPct(sc.totalStressedLossPct, 1)})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-100">
                        {formatUsd(sc.postShockNetValueUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Correlation Matrix + Component Risk Contribution */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <CorrelationHeatmap
              correlationMatrix={data.correlationMatrix}
              onSelectMint={onInspectMint}
            />

            <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-4">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-4 w-4 text-amber-400" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Component Risk Contribution
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Marginal variance share vs capital weight across holdings
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {riskContributionRows.map((pos) => {
                  const contrib = pos.riskContributionPct ?? pos.weightPct;
                  const clamped = Math.max(0, Math.min(100, contrib));
                  return (
                    <div key={pos.mint} className="space-y-1">
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <button
                          type="button"
                          onClick={() => onInspectMint(pos.mint)}
                          className="flex items-center gap-2 font-semibold text-slate-200 transition hover:text-emerald-300"
                        >
                          <span>{pos.symbol}</span>
                          <span className="font-mono text-[10px] font-normal text-slate-500">
                            Wt {formatPct(pos.weightPct, 1)}
                          </span>
                          {pos.betaToSol !== null && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                              β {pos.betaToSol.toFixed(2)}
                            </span>
                          )}
                        </button>
                        <span className="font-mono font-bold text-slate-100">
                          {pos.riskContributionPct !== null
                            ? `${pos.riskContributionPct.toFixed(1)}% risk`
                            : `${pos.weightPct.toFixed(1)}% wt`}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
                        <div
                          style={{ width: `${Math.max(2, clamped)}%` }}
                          className={`h-full rounded-full ${scoreBarClass(pos.tailRiskScore)}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Position-Level Risk Breakdown Table */}
          <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0d131d]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Position-Level Risk Breakdown
                </h3>
                <p className="text-[11px] text-slate-400">
                  Click any holding to open its full multi-pool execution &amp;
                  Blink audit
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0a0f18] text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-4 py-2.5">Token</th>
                    <th className="px-3 py-2.5 text-right">Balance / Spot</th>
                    <th className="px-3 py-2.5 text-right">Gross / Weight</th>
                    <th className="px-3 py-2.5 text-right">Pool Liquidity</th>
                    <th className="px-3 py-2.5 text-right">Exit Slip / Cost</th>
                    <th className="px-3 py-2.5 text-right">Net Exit Value</th>
                    <th className="px-3 py-2.5 text-right">VaR95 / SOL β</th>
                    <th className="px-3 py-2.5 text-center">Risk / Gate</th>
                    <th className="px-4 py-2.5 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 tabular-nums">
                  {data.positions.map((pos) => (
                    <tr
                      key={pos.mint}
                      onClick={() => onInspectMint(pos.mint)}
                      className="cursor-pointer transition hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {pos.imageUrl ? (
                            <img
                              src={pos.imageUrl}
                              alt={pos.symbol}
                              className="h-7 w-7 rounded-full border border-slate-700 bg-slate-900 object-cover"
                            />
                          ) : (
                            <div className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-700 bg-slate-800 font-mono text-[10px] font-bold text-slate-300">
                              {pos.symbol.slice(0, 3).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-slate-100">
                              {pos.symbol}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {shortAddress(pos.mint, 4)}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-3 text-right font-mono">
                        <div className="text-slate-200">
                          {formatNumber(pos.uiAmount, pos.uiAmount >= 1000 ? 0 : 2)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          @ {formatUsd(pos.priceUsd)}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-right font-mono">
                        <div className="font-medium text-slate-100">
                          {formatUsd(pos.grossValueUsd)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {formatPct(pos.weightPct, 1)}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-right font-mono text-slate-300">
                        {formatUsd(pos.totalLiquidityUsd, true)}
                      </td>

                      <td className="px-3 py-3 text-right font-mono">
                        <div
                          className={
                            pos.estimatedExitSlippagePct > maxSlippagePct
                              ? "font-semibold text-rose-400"
                              : "text-emerald-400"
                          }
                        >
                          {formatPct(pos.estimatedExitSlippagePct)}
                        </div>
                        <div className="text-[10px] text-rose-300/80">
                          -{formatUsd(pos.exitCostUsd)}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-right font-mono font-semibold text-slate-100">
                        {formatUsd(pos.netLiquidationValueUsd)}
                      </td>

                      <td className="px-3 py-3 text-right font-mono">
                        <div className="text-amber-300">
                          {pos.var95Pct !== null ? formatPct(pos.var95Pct) : "—"}
                        </div>
                        <div className="text-[10px] text-cyan-300">
                          {pos.betaToSol !== null
                            ? `β ${pos.betaToSol.toFixed(2)}`
                            : "β —"}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <span
                            className={`font-mono text-xs font-bold ${scoreColorClass(pos.tailRiskScore)}`}
                          >
                            {Math.round(pos.tailRiskScore)}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${verdictBadgeClasses(pos.verdict)}`}
                          >
                            {pos.verdict}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300">
                          <span>Audit</span>
                          <ArrowRight className="h-3 w-3" />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
