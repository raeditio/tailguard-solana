#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE_URL = (
  process.env.TAILGUARD_API_BASE_URL ||
  "https://tailguard-solana-drab.vercel.app"
).replace(/\/$/, "");

const API_KEY = (process.env.TAILGUARD_API_KEY || "").trim();
const PAYMENT_SIGNATURE = (process.env.X402_PAYMENT_SIGNATURE || "").trim();

async function callTailGuard(path, init = {}) {
  const headers = {
    Accept: "application/json",
    ...(init.headers || {}),
  };

  if (API_KEY) {
    headers["x-tailguard-api-key"] = API_KEY;
  }
  if (PAYMENT_SIGNATURE) {
    headers["PAYMENT-SIGNATURE"] = PAYMENT_SIGNATURE;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers,
  });

  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }

  if (response.status === 402) {
    const paymentRequired = response.headers.get("payment-required");
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              status: 402,
              error: "x402 Payment Required",
              message:
                "This TailGuard API endpoint requires USDC payment via x402 (Base or Solana) or a subscriber key in TAILGUARD_API_KEY.",
              paymentRequiredHeader: paymentRequired,
              body: parsed,
              catalogUrl: `${BASE_URL}/api/v1/x402/catalog`,
              developersUrl: `${BASE_URL}/developers`,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (!response.ok) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              status: response.status,
              error: parsed,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(parsed, null, 2),
      },
    ],
  };
}

const server = new McpServer({
  name: "tailguard-solana-risk",
  version: "1.0.0",
});

server.tool(
  "tailguard_get_catalog",
  "Fetch TailGuard x402 API pricing, accepted USDC networks (Solana & Base), Bazaar discovery schemas, and subscription details (free).",
  {},
  async () => {
    return callTailGuard("/api/v1/x402/catalog");
  }
);

server.tool(
  "tailguard_scan_pools",
  "Scan trending Solana DEX pools scored 0-100 on multi-pool exit slippage, FDV/TVL fragility, 24h order flow, and pool age ($0.01 USDC via x402 or subscription key).",
  {
    duration: z.enum(["5m", "1h", "6h", "24h"]).default("24h"),
    tradeSizeUsd: z.number().min(100).max(5000000).default(10000),
    maxSlippagePct: z.number().min(0.3).max(25).default(2),
  },
  async ({ duration, tradeSizeUsd, maxSlippagePct }) => {
    const qs = new URLSearchParams({
      duration,
      tradeSizeUsd: String(tradeSizeUsd),
      maxSlippagePct: String(maxSlippagePct),
    });
    return callTailGuard(`/api/v1/x402/scanner?${qs.toString()}`);
  }
);

server.tool(
  "tailguard_audit_token",
  "Audit a Solana SPL token mint: aggregates CoinGecko multi-pool liquidity, 168h OHLCV Historical 95%/99% VaR & CVaR, SOL Beta, Kurtosis, $1K-$250K slippage curve, and live Jupiter quote impact ($0.02 USDC via x402 or subscription key).",
  {
    mint: z.string().min(32).max(44),
    tradeSizeUsd: z.number().min(100).max(5000000).default(10000),
    maxSlippagePct: z.number().min(0.3).max(25).default(2),
  },
  async ({ mint, tradeSizeUsd, maxSlippagePct }) => {
    const qs = new URLSearchParams({
      tradeSizeUsd: String(tradeSizeUsd),
      maxSlippagePct: String(maxSlippagePct),
    });
    return callTailGuard(
      `/api/v1/x402/token/${encodeURIComponent(mint)}?${qs.toString()}`
    );
  }
);

server.tool(
  "tailguard_stress_portfolio",
  "Stress-test a Solana mainnet wallet or custom token basket for Liquidity-Adjusted Net Exit Value, Pairwise Correlation Matrix, Euler Risk Contributions, Portfolio VaR/CVaR, and -15%/-30%/-50% SOL crash scenarios ($0.03 USDC via x402 or subscription key).",
  {
    walletAddress: z.string().min(32).max(44).optional(),
    customHoldings: z
      .array(
        z.object({
          mint: z.string().min(32).max(44),
          uiAmount: z.number().positive(),
        })
      )
      .optional(),
    maxSlippagePct: z.number().min(0.3).max(25).default(2),
  },
  async ({ walletAddress, customHoldings, maxSlippagePct }) => {
    return callTailGuard("/api/v1/x402/portfolio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        walletAddress,
        customHoldings,
        maxSlippagePct,
      }),
    });
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
