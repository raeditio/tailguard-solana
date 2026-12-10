"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Briefcase,
  Code2,
  Crosshair,
  ExternalLink,
  Radar,
} from "lucide-react";
import { PortfolioTab } from "@/components/PortfolioTab";
import { ScannerTab } from "@/components/ScannerTab";
import { TokenAuditTab } from "@/components/TokenAuditTab";
import { WalletButton } from "@/components/WalletButton";
import type { CoinGeckoTier } from "@/lib/types";

type DeskTab = "scanner" | "audit" | "portfolio";

interface HealthPayload {
  status: string;
  dataSourceTier: CoinGeckoTier;
  rpcConfigured?: boolean;
  jupiterKeyConfigured?: boolean;
}

const DEFAULT_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

function tierDisplayLabel(tier: CoinGeckoTier | null): string {
  switch (tier) {
    case "coingecko-pro":
      return "CoinGecko Pro API";
    case "coingecko-demo":
      return "CoinGecko Demo API";
    case "geckoterminal-public":
      return "CoinGecko / GeckoTerminal";
    default:
      return "Connecting CoinGecko...";
  }
}

export default function TailGuardPage() {
  const [activeTab, setActiveTab] = useState<DeskTab>("scanner");
  const [selectedMint, setSelectedMint] = useState<string>(DEFAULT_MINT);
  const [tradeSizeUsd, setTradeSizeUsd] = useState<number>(10_000);
  const [maxSlippagePct, setMaxSlippagePct] = useState<number>(2);
  const [connectedAddress, setConnectedAddress] = useState<string | null>(null);
  const [walletScanTrigger, setWalletScanTrigger] = useState<number>(0);
  const [health, setHealth] = useState<HealthPayload | null>(null);

  useEffect(() => {
    let active = true;
    const loadHealth = async () => {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as HealthPayload;
        if (active) setHealth(json);
      } catch {
        // Keep subtle fallback state
      }
    };
    void loadHealth();
    return () => {
      active = false;
    };
  }, []);

  const handleAuditToken = useCallback((mint: string) => {
    setSelectedMint(mint);
    setActiveTab("audit");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleScanConnectedWallet = useCallback((address: string) => {
    setConnectedAddress(address);
    setActiveTab("portfolio");
    setWalletScanTrigger((prev) => prev + 1);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#070b11] text-slate-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#070b11]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <img
              src="/tailguard-icon.svg"
              alt="TailGuard shield icon"
              className="h-9 w-9 rounded-lg border border-emerald-500/30 bg-[#0d131d] p-1 shadow-[0_0_18px_rgba(16,185,129,0.18)]"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">
                  TailGuard
                </h1>
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-300">
                  Solana Desk
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Long-Tail Liquidity, VaR/CVaR &amp; Execution Risk Terminal
              </p>
            </div>
          </div>

          {/* Status, Attribution & Wallet */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Live CoinGecko API Tier Status Pill */}
            <div
              className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-[#0d131d] px-3 py-1 text-[11px] text-slate-300"
              title="Live CoinGecko Onchain API data tier"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              <span className="font-medium">
                {tierDisplayLabel(health?.dataSourceTier ?? null)}
              </span>
            </div>

            {/* Prominent CoinGecko Attribution Badge */}
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300 transition hover:border-emerald-400 hover:bg-emerald-500/20"
            >
              <span>Data by CoinGecko API</span>
              <ExternalLink className="h-3 w-3" />
            </a>

            {/* Paid x402 / MCP Developer Portal Link */}
            <Link
              href="/developers"
              className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold text-cyan-300 transition hover:border-cyan-400 hover:bg-cyan-500/20"
            >
              <Code2 className="h-3 w-3" />
              <span>API / x402</span>
            </Link>

            {/* Solana Wallet Connect Button */}
            <WalletButton
              connectedAddress={connectedAddress}
              onAddressChange={setConnectedAddress}
              onScanWallet={handleScanConnectedWallet}
            />
          </div>
        </div>

        {/* Desk Tab Bar */}
        <div className="border-t border-slate-800/70 bg-[#0a0f18]">
          <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setActiveTab("scanner")}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold whitespace-nowrap transition ${
                activeTab === "scanner"
                  ? "border-emerald-400 text-emerald-300"
                  : "border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <Radar className="h-4 w-4" />
              <span>Long-Tail Risk Scanner</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("audit")}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold whitespace-nowrap transition ${
                activeTab === "audit"
                  ? "border-emerald-400 text-emerald-300"
                  : "border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <Crosshair className="h-4 w-4" />
              <span>Token Execution Audit</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("portfolio")}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold whitespace-nowrap transition ${
                activeTab === "portfolio"
                  ? "border-emerald-400 text-emerald-300"
                  : "border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200"
              }`}
            >
              <Briefcase className="h-4 w-4" />
              <span>Wallet Stress Lab</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {activeTab === "scanner" && (
          <ScannerTab
            tradeSizeUsd={tradeSizeUsd}
            maxSlippagePct={maxSlippagePct}
            onTradeSizeChange={setTradeSizeUsd}
            onMaxSlippageChange={setMaxSlippagePct}
            onAuditToken={handleAuditToken}
          />
        )}

        {activeTab === "audit" && (
          <TokenAuditTab
            mint={selectedMint}
            tradeSizeUsd={tradeSizeUsd}
            maxSlippagePct={maxSlippagePct}
            connectedAddress={connectedAddress}
            onMintChange={setSelectedMint}
            onTradeSizeChange={setTradeSizeUsd}
            onMaxSlippageChange={setMaxSlippagePct}
          />
        )}

        {activeTab === "portfolio" && (
          <PortfolioTab
            connectedAddress={connectedAddress}
            maxSlippagePct={maxSlippagePct}
            onInspectMint={handleAuditToken}
            autoScanTrigger={walletScanTrigger}
          />
        )}
      </main>

      {/* Institutional Footer */}
      <footer className="border-t border-slate-800/90 bg-[#0a0f18]">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-emerald-300 hover:underline"
            >
              Data by CoinGecko API
            </a>
            <span className="text-slate-600">·</span>
            <span>
              On-chain DEX data provided by CoinGecko / GeckoTerminal
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px]">
            <a
              href="/actions.json"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-slate-400 transition hover:text-emerald-300"
            >
              <span>/actions.json</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href="/api/health"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-slate-400 transition hover:text-emerald-300"
            >
              <span>/api/health</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
