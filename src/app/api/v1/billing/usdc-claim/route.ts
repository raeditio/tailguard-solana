import { NextRequest, NextResponse } from "next/server";
import { issueSubscriptionKey } from "@/lib/subscriptions";
import {
  extractBaseUsdcTransferAmount,
  extractSolanaUsdcTransferAmount,
  getPrepaidConfig,
  type EvmLogEntry,
  type SolanaTransactionResult,
} from "@/lib/usdc-claim";
import { getX402EnvConfig } from "@/lib/x402";

export const dynamic = "force-dynamic";

interface ClaimRequestBody {
  network?: "solana" | "base";
  txHash?: string;
  label?: string;
}

export async function POST(request: NextRequest) {
  try {
    if (!process.env.TAILGUARD_SUBSCRIPTION_SECRET?.trim()) {
      return NextResponse.json(
        {
          error:
            "Subscription key issuance is not configured (TAILGUARD_SUBSCRIPTION_SECRET missing).",
        },
        { status: 503 }
      );
    }

    const body = (await request.json()) as ClaimRequestBody;
    const network = body.network;
    const txHash = body.txHash?.trim() ?? "";

    if (network !== "solana" && network !== "base") {
      return NextResponse.json(
        { error: "network must be 'solana' or 'base'." },
        { status: 400 }
      );
    }
    if (!txHash) {
      return NextResponse.json(
        { error: "txHash is required." },
        { status: 400 }
      );
    }

    const x402Cfg = getX402EnvConfig();
    const { minPriceUsdc, durationDays } = getPrepaidConfig();
    let verifiedUsdc = 0;

    if (network === "solana") {
      if (!x402Cfg.payToSolana) {
        return NextResponse.json(
          { error: "Solana payout address (X402_PAY_TO_SOLANA) is not configured." },
          { status: 503 }
        );
      }
      if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(txHash)) {
        return NextResponse.json(
          { error: "Invalid Solana transaction signature format." },
          { status: 400 }
        );
      }

      const rpcUrl =
        process.env.SOLANA_RPC_URL?.trim() ||
        "https://api.mainnet-beta.solana.com";
      const rpcRes = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getTransaction",
          params: [
            txHash,
            { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 },
          ],
        }),
        cache: "no-store",
      });

      const rpcJson = (await rpcRes.json()) as {
        result?: SolanaTransactionResult | null;
        error?: { message?: string };
      };
      if (!rpcRes.ok || rpcJson.error) {
        return NextResponse.json(
          { error: rpcJson.error?.message || "Solana RPC lookup failed." },
          { status: 502 }
        );
      }
      if (!rpcJson.result) {
        return NextResponse.json(
          { error: "Solana transaction not found or not yet finalized." },
          { status: 404 }
        );
      }
      if (rpcJson.result.meta?.err !== null && rpcJson.result.meta?.err !== undefined) {
        return NextResponse.json(
          { error: "Solana transaction failed on-chain." },
          { status: 400 }
        );
      }

      verifiedUsdc = extractSolanaUsdcTransferAmount(
        rpcJson.result,
        x402Cfg.payToSolana
      );
    } else {
      if (!x402Cfg.payToEvm) {
        return NextResponse.json(
          { error: "Base EVM payout address (X402_PAY_TO_EVM) is not configured." },
          { status: 503 }
        );
      }
      if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
        return NextResponse.json(
          { error: "Invalid Base transaction hash format." },
          { status: 400 }
        );
      }

      const baseRpcUrl =
        process.env.BASE_RPC_URL?.trim() || "https://mainnet.base.org";
      const rpcRes = await fetch(baseRpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_getTransactionReceipt",
          params: [txHash],
        }),
        cache: "no-store",
      });

      const rpcJson = (await rpcRes.json()) as {
        result?: {
          status?: string;
          logs?: EvmLogEntry[];
        } | null;
        error?: { message?: string };
      };
      if (!rpcRes.ok || rpcJson.error) {
        return NextResponse.json(
          { error: rpcJson.error?.message || "Base RPC lookup failed." },
          { status: 502 }
        );
      }
      if (!rpcJson.result) {
        return NextResponse.json(
          { error: "Base transaction receipt not found yet." },
          { status: 404 }
        );
      }
      if (rpcJson.result.status !== "0x1") {
        return NextResponse.json(
          { error: "Base transaction reverted on-chain." },
          { status: 400 }
        );
      }

      verifiedUsdc = extractBaseUsdcTransferAmount(
        rpcJson.result.logs,
        x402Cfg.payToEvm.toLowerCase()
      );
    }

    if (verifiedUsdc + 1e-6 < minPriceUsdc) {
      return NextResponse.json(
        {
          error: `Verified USDC transfer (${verifiedUsdc.toFixed(2)} USDC) is below required ${minPriceUsdc} USDC minimum.`,
          verifiedUsdc,
          minPriceUsdc,
        },
        { status: 400 }
      );
    }

    const { apiKey, payload } = issueSubscriptionKey(
      `${network}:${txHash.toLowerCase()}`,
      durationDays
    );

    return NextResponse.json({
      apiKey,
      expiresAt: payload.exp,
      durationDays,
      verifiedUsdc: Math.round(verifiedUsdc * 1_000_000) / 1_000_000,
      network,
      txHash,
      label: body.label?.trim() || undefined,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to verify USDC claim";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
