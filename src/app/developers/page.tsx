"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";

interface CatalogNetwork {
  network: string;
  asset: string;
  payTo: string;
}

interface CatalogEndpoint {
  id: string;
  method: string;
  url: string;
  priceUsd: string;
  description: string;
}

interface X402CatalogPayload {
  protocol: string;
  version: number;
  app: string;
  configured: boolean;
  networkMode: string;
  facilitatorUrl: string;
  acceptedNetworks: CatalogNetwork[];
  subscription: {
    header: string;
    priceUsdMonthly: string;
    helioPayLinkConfigured: boolean;
  };
  endpoints: CatalogEndpoint[];
}

function CopySnippet({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0d131d] overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800/80 bg-[#0a0f18] px-4 py-2.5">
        <span className="font-mono text-xs font-semibold text-slate-300">
          {title}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0d131d] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-300"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-300">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default function DevelopersPage() {
  const [catalog, setCatalog] = useState<X402CatalogPayload | null>(null);
  const [origin, setOrigin] = useState("https://tailguard-solana-drab.vercel.app");

  const helioPayLink =
    process.env.NEXT_PUBLIC_HELIO_PAY_LINK?.trim() || "";

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
    let active = true;
    const loadCatalog = async () => {
      try {
        const res = await fetch("/api/v1/x402/catalog", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as X402CatalogPayload;
        if (active) setCatalog(json);
      } catch {
        // Non-blocking
      }
    };
    void loadCatalog();
    return () => {
      active = false;
    };
  }, []);

  const curlSnippet = `# 1. Probe x402 payment requirements (returns HTTP 402 + PAYMENT-REQUIRED header)
curl -i "${origin}/api/v1/x402/scanner?duration=24h&tradeSizeUsd=10000&maxSlippagePct=2"

# 2. Or call with a $19/mo USDC subscriber key
curl -H "x-tailguard-api-key: tg_live_YOUR_SUBSCRIPTION_KEY" \\
  "${origin}/api/v1/x402/token/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN?tradeSizeUsd=25000"`;

  const tsSnippet = `import { x402Client, wrapFetchWithPayment } from "@x402/fetch";
import { ExactSvmScheme } from "@x402/svm/exact/client";

// Any Solana/Base agent wallet pays $0.01-$0.03 USDC per call automatically
const client = new x402Client().register("solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", new ExactSvmScheme(signer));
const paidFetch = wrapFetchWithPayment(fetch, client);

const res = await paidFetch("${origin}/api/v1/x402/portfolio", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    walletAddress: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY",
    maxSlippagePct: 2,
  }),
});
const report = await res.json();`;

  const mcpSnippet = `{
  "mcpServers": {
    "tailguard-solana-risk": {
      "command": "node",
      "args": ["mcp/tailguard-mcp-server.mjs"],
      "env": {
        "TAILGUARD_API_BASE_URL": "${origin}",
        "TAILGUARD_API_KEY": "tg_live_OPTIONAL_PRO_KEY"
      }
    }
  }
}`;

  return (
    <div className="flex min-h-screen flex-col bg-[#070b11] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#070b11]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0d131d] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Terminal</span>
            </Link>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-white">
                TailGuard x402 API &amp; MCP
              </h1>
              <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-cyan-300">
                Pay-Per-Call USDC
              </span>
            </div>
          </div>

          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300 transition hover:border-emerald-400 hover:bg-emerald-500/20"
          >
            <span>Data by CoinGecko API</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-8 sm:px-6">
        {/* Hero + Status Banner */}
        <section className="rounded-2xl border border-slate-800 bg-[#0d131d] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                <Zap className="h-3.5 w-3.5" />
                <span>x402 v2 + Bazaar Discovery + Solana/Base USDC</span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-white">
                Pre-Trade Solana Risk Intelligence for AI Agents &amp; Quant Bots
              </h2>
              <p className="text-sm leading-relaxed text-slate-400">
                Every TailGuard execution-risk, Historical VaR/CVaR, and wallet stress-test endpoint
                is available via instant HTTP 402 micropayments (1–2s on-chain USDC settlement on
                Solana or Base) or a flat{" "}
                <span className="font-semibold text-slate-200">$19/mo USDC</span> API key.
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#070b11] p-4 min-w-[250px] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Gateway Status</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    catalog?.configured
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40"
                      : "bg-amber-500/15 text-amber-300 border border-amber-500/40"
                  }`}
                >
                  {catalog?.configured ? "LIVE · ACCEPTING USDC" : "SETUP PAYOUT WALLET"}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Facilitator</span>
                <span className="font-mono text-[11px] text-slate-200 truncate max-w-[165px]">
                  {catalog?.facilitatorUrl ?? "https://facilitator.payai.network"}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Networks</span>
                <span className="font-mono text-[11px] text-slate-200">
                  {catalog?.acceptedNetworks.length
                    ? catalog.acceptedNetworks.map((n) => n.asset).join(" · ")
                    : "Solana + Base USDC"}
                </span>
              </div>
              <Link
                href="/api/v1/x402/catalog"
                className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d131d] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300"
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>Inspect Live JSON Catalog</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Pricing Grid */}
        <section className="grid gap-4 md:grid-cols-3">
          {[
            {
              price: "$0.01",
              unit: "USDC / call",
              method: "GET",
              path: "/api/v1/x402/scanner",
              title: "Long-Tail Risk Scanner",
              desc: "Scores trending Solana DEX pools 0–100 on multi-pool exit slippage, FDV/TVL, 24h order flow, and pool maturity.",
            },
            {
              price: "$0.02",
              unit: "USDC / call",
              method: "GET",
              path: "/api/v1/x402/token/{mint}",
              title: "Token Execution & Tail Audit",
              desc: "Aggregates DEX pools, 168h OHLCV Historical 95%/99% VaR & CVaR, SOL Beta, Kurtosis, $1K–$250K slippage curve & Jupiter check.",
            },
            {
              price: "$0.03",
              unit: "USDC / call",
              method: "POST",
              path: "/api/v1/x402/portfolio",
              title: "Solana Wallet Stress Lab",
              desc: "Scans live SOL + SPL + Token-2022 holdings for Net Exit Value, Correlation Matrix, Euler Risk Share & -15%/-30%/-50% SOL shocks.",
            },
          ].map((item) => (
            <div
              key={item.path}
              className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0d131d] p-5"
            >
              <div className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <span className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                    {item.price}
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    {item.unit}
                  </span>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    {item.desc}
                  </p>
                </div>
              </div>
              <div className="mt-4 rounded-lg border border-slate-800 bg-[#070b11] px-3 py-2 font-mono text-[11px] text-cyan-300">
                <span className="mr-2 font-bold text-emerald-400">
                  {item.method}
                </span>
                {item.path}
              </div>
            </div>
          ))}
        </section>

        {/* Subscription Tier + MCP Server Info */}
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-5 space-y-3">
            <div className="flex items-center gap-2 text-emerald-300">
              <KeyRound className="h-4 w-4" />
              <h3 className="text-sm font-semibold text-white">
                Pro API Key Subscription ($19/mo USDC)
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Prefer a static API key instead of per-request x402 signatures? Subscribe with USDC
              on Solana or Base via MoonPay Commerce (Helio) and pass{" "}
              <code className="rounded bg-slate-900 px-1.5 py-0.5 text-emerald-300">
                x-tailguard-api-key
              </code>{" "}
              on any{" "}
              <code className="rounded bg-slate-900 px-1.5 py-0.5 text-slate-200">
                /api/v1/x402/*
              </code>{" "}
              endpoint.
            </p>
            {helioPayLink ? (
              <a
                href={helioPayLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                <span>Subscribe $19/mo in USDC</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : (
              <div className="rounded-lg border border-slate-800 bg-[#070b11] px-3 py-2 text-xs text-slate-400">
                Set <code className="text-slate-200">NEXT_PUBLIC_HELIO_PAY_LINK</code> and{" "}
                <code className="text-slate-200">TAILGUARD_SUBSCRIPTION_SECRET</code> to enable
                instant webhook-minted API keys at{" "}
                <code className="text-slate-200">/api/v1/billing/helio-webhook</code>.
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0d131d] p-5 space-y-3">
            <div className="flex items-center gap-2 text-cyan-300">
              <Cpu className="h-4 w-4" />
              <h3 className="text-sm font-semibold text-white">
                Bazaar-Ready MCP Server (Claude / Cursor / Agents)
              </h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Run{" "}
              <code className="rounded bg-slate-900 px-1.5 py-0.5 text-cyan-300">
                node mcp/tailguard-mcp-server.mjs
              </code>{" "}
              to expose <code className="text-slate-200">tailguard_scan_pools</code>,{" "}
              <code className="text-slate-200">tailguard_audit_token</code>, and{" "}
              <code className="text-slate-200">tailguard_stress_portfolio</code> directly to any
              MCP-compatible AI agent.
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>
                Bazaar discovery metadata is automatically advertised on every 402 response.
              </span>
            </div>
          </div>
        </section>

        {/* Code Examples */}
        <section className="space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Terminal className="h-4 w-4 text-emerald-400" />
            <span>Quickstart Snippets</span>
          </div>
          <CopySnippet title="cURL · Probe x402 Challenge or Call with API Key" code={curlSnippet} />
          <CopySnippet title="TypeScript · Autonomous Agent Payment (@x402/fetch)" code={tsSnippet} />
          <CopySnippet title="MCP Client Config · claude_desktop_config.json" code={mcpSnippet} />
        </section>
      </main>
    </div>
  );
}
