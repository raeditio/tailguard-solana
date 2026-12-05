import { NextRequest, NextResponse } from "next/server";
import { ACTIONS_CORS_HEADERS } from "@/lib/actions-headers";
import { getMultiTokenInfo, getTokenPools, SOL_MINT } from "@/lib/coingecko";
import { buildJupiterSwapTransaction } from "@/lib/jupiter";
import {
  computeExecutionRisk,
  computeTailRiskAssessment,
} from "@/lib/risk-engine";
import { isValidSolanaAddress } from "@/lib/solana";

export const dynamic = "force-dynamic";

const DEFAULT_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: ACTIONS_CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams, origin } = new URL(request.url);
    const mint = (searchParams.get("mint") || DEFAULT_MINT).trim();
    const maxSlippagePct = Math.min(
      Math.max(Number(searchParams.get("maxSlippagePct") ?? "2") || 2, 0.3),
      25
    );

    if (!isValidSolanaAddress(mint)) {
      return NextResponse.json(
        { message: "Invalid Solana token mint address." },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }

    const [poolsRes, infoRes] = await Promise.all([
      getTokenPools(mint, 6),
      getMultiTokenInfo([mint, SOL_MINT]),
    ]);

    const tokenInfo = infoRes.tokens[mint];
    const solPriceUsd = infoRes.tokens[SOL_MINT]?.priceUsd || 150;
    const symbol =
      tokenInfo?.symbol ||
      poolsRes.pools[0]?.baseToken.symbol ||
      `${mint.slice(0, 4)}...${mint.slice(-4)}`;

    const sampleTradeUsd = Math.round(solPriceUsd * 5); // Check risk at a 5 SOL reference ticket
    const execution = computeExecutionRisk(
      poolsRes.pools,
      sampleTradeUsd,
      maxSlippagePct
    );
    const assessment = computeTailRiskAssessment(
      execution,
      null,
      maxSlippagePct
    );

    const appOrigin =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || origin;
    const icon = tokenInfo?.imageUrl || `${appOrigin}/tailguard-icon.svg`;
    const isBlocked = assessment.verdict === "BLOCK";

    const description = [
      `Verdict: ${assessment.verdict} (Tail Risk ${assessment.overallScore.toFixed(1)}/100 · Grade ${assessment.grade}).`,
      `DEX Liquidity: $${Math.round(execution.totalLiquidityUsd).toLocaleString("en-US")} across ${poolsRes.pools.length} CoinGecko-indexed Solana pools.`,
      `Max Safe Ticket (≤${maxSlippagePct}% slip): $${Math.round(execution.maxSafePositionUsd).toLocaleString("en-US")}.`,
      `Data by CoinGecko API.`,
    ].join(" ");

    return NextResponse.json(
      {
        type: "action",
        icon,
        title: `TailGuard Risk-Gated Swap · ${symbol}`,
        description,
        label: isBlocked ? "Risk Gate Blocked" : `Buy ${symbol}`,
        disabled: isBlocked,
        ...(isBlocked
          ? {
              error: {
                message:
                  assessment.reasons[0] ||
                  "Token breached TailGuard liquidity/slippage risk gate.",
              },
            }
          : {}),
        links: {
          actions: [
            {
              type: "transaction",
              label: "Buy 0.1 SOL (Guarded)",
              href: `/api/actions/guard?mint=${encodeURIComponent(mint)}&amount=0.1&maxSlippagePct=${maxSlippagePct}`,
            },
            {
              type: "transaction",
              label: "Buy 0.5 SOL (Guarded)",
              href: `/api/actions/guard?mint=${encodeURIComponent(mint)}&amount=0.5&maxSlippagePct=${maxSlippagePct}`,
            },
            {
              type: "transaction",
              label: "Custom SOL",
              href: `/api/actions/guard?mint=${encodeURIComponent(mint)}&amount={amount}&maxSlippagePct=${maxSlippagePct}`,
              parameters: [
                {
                  name: "amount",
                  label: "SOL amount (risk-checked before signing)",
                  type: "number",
                  required: true,
                },
              ],
            },
          ],
        },
      },
      { headers: ACTIONS_CORS_HEADERS }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to construct TailGuard Blink";
    return NextResponse.json(
      { message },
      { status: 500, headers: ACTIONS_CORS_HEADERS }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const mint = (searchParams.get("mint") || DEFAULT_MINT).trim();
    const amountSol = Number(searchParams.get("amount") || "0.1");
    const maxSlippagePct = Math.min(
      Math.max(Number(searchParams.get("maxSlippagePct") ?? "2") || 2, 0.3),
      25
    );

    const body = (await request.json()) as { account?: string };
    const account = body?.account?.trim() ?? "";

    if (!isValidSolanaAddress(account)) {
      return NextResponse.json(
        { message: "Invalid Solana account public key." },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }
    if (!isValidSolanaAddress(mint) || mint === SOL_MINT) {
      return NextResponse.json(
        { message: "Target mint must be a valid non-SOL SPL token." },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }
    if (!Number.isFinite(amountSol) || amountSol <= 0 || amountSol > 1000) {
      return NextResponse.json(
        { message: "Amount must be between 0 and 1,000 SOL." },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }

    // Re-evaluate CoinGecko liquidity & TailGuard risk gate server-side before generating any tx
    const [poolsRes, infoRes] = await Promise.all([
      getTokenPools(mint, 6),
      getMultiTokenInfo([mint, SOL_MINT]),
    ]);
    const solPriceUsd = infoRes.tokens[SOL_MINT]?.priceUsd || 150;
    const tradeUsd = amountSol * solPriceUsd;
    const execution = computeExecutionRisk(
      poolsRes.pools,
      tradeUsd,
      maxSlippagePct
    );
    const assessment = computeTailRiskAssessment(
      execution,
      null,
      maxSlippagePct
    );

    if (assessment.verdict === "BLOCK") {
      return NextResponse.json(
        {
          message: `TailGuard BLOCKED trade ($${tradeUsd.toFixed(0)}): estimated slippage ${execution.estimatedSlippagePct.toFixed(2)}% exceeds guard (${maxSlippagePct}%). Max safe ticket is $${Math.round(execution.maxSafePositionUsd).toLocaleString("en-US")}.`,
        },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }

    const lamports = BigInt(Math.round(amountSol * 1e9)).toString();
    const swap = await buildJupiterSwapTransaction({
      inputMint: SOL_MINT,
      outputMint: mint,
      amountAtomic: lamports,
      slippageBps: Math.round(maxSlippagePct * 100),
      userPublicKey: account,
    });

    if (swap.priceImpactPct > maxSlippagePct) {
      return NextResponse.json(
        {
          message: `TailGuard BLOCKED on Jupiter route check: live price impact ${swap.priceImpactPct.toFixed(2)}% exceeds ${maxSlippagePct}% limit.`,
        },
        { status: 400, headers: ACTIONS_CORS_HEADERS }
      );
    }

    const symbol =
      infoRes.tokens[mint]?.symbol ||
      poolsRes.pools[0]?.baseToken.symbol ||
      mint.slice(0, 6);

    return NextResponse.json(
      {
        type: "transaction",
        transaction: swap.swapTransaction,
        message: `TailGuard ${assessment.verdict}: Swapping ${amountSol} SOL -> ${symbol} (Impact: ${swap.priceImpactPct.toFixed(2)}%, Route: ${swap.routeLabels.join(" -> ") || "Jupiter"}). Data by CoinGecko API.`,
      },
      { headers: ACTIONS_CORS_HEADERS }
    );
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to build risk-gated swap transaction";
    return NextResponse.json(
      { message },
      { status: 500, headers: ACTIONS_CORS_HEADERS }
    );
  }
}
