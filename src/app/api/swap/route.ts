import { NextRequest, NextResponse } from "next/server";
import {
  SOL_MINT,
  USDC_MINT,
  getMultiTokenInfo,
  getTokenPools,
} from "@/lib/coingecko";
import {
  buildJupiterSwapTransaction,
  uiAmountToAtomicBigInt,
} from "@/lib/jupiter";
import {
  computeExecutionRisk,
  computeTailRiskAssessment,
} from "@/lib/risk-engine";
import { isValidSolanaAddress } from "@/lib/solana";

export const dynamic = "force-dynamic";

interface SwapRequestBody {
  inputMint?: string;
  outputMint?: string;
  amountUi?: number;
  inputDecimals?: number;
  maxSlippagePct?: number;
  userPublicKey?: string;
  overrideRiskGate?: boolean;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as SwapRequestBody;
    const inputMint = body.inputMint?.trim() ?? "";
    const outputMint = body.outputMint?.trim() ?? "";
    const userPublicKey = body.userPublicKey?.trim() ?? "";
    const amountUi = Number(body.amountUi);
    const maxSlippagePct = Math.min(
      Math.max(Number(body.maxSlippagePct ?? 2) || 2, 0.3),
      25
    );
    const overrideRiskGate = Boolean(body.overrideRiskGate);

    if (!isValidSolanaAddress(inputMint) || !isValidSolanaAddress(outputMint)) {
      return NextResponse.json(
        { error: "Valid inputMint and outputMint Solana addresses are required." },
        { status: 400 }
      );
    }
    if (inputMint === outputMint) {
      return NextResponse.json(
        { error: "inputMint and outputMint must differ." },
        { status: 400 }
      );
    }
    if (!isValidSolanaAddress(userPublicKey)) {
      return NextResponse.json(
        { error: "Valid userPublicKey Solana wallet address is required." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amountUi) || amountUi <= 0 || amountUi > 1e12) {
      return NextResponse.json(
        { error: "amountUi must be a positive finite number." },
        { status: 400 }
      );
    }

    // Identify the primary non-SOL/non-USDC token to audit, or fall back to outputMint
    const targetMint =
      inputMint !== SOL_MINT && inputMint !== USDC_MINT
        ? inputMint
        : outputMint !== SOL_MINT && outputMint !== USDC_MINT
          ? outputMint
          : outputMint;

    const [poolsRes, infoRes] = await Promise.all([
      getTokenPools(targetMint, 6),
      getMultiTokenInfo([inputMint, outputMint, targetMint]),
    ]);

    const inputInfo = infoRes.tokens[inputMint];
    const inputDecimals =
      typeof body.inputDecimals === "number" &&
      Number.isInteger(body.inputDecimals) &&
      body.inputDecimals >= 0 &&
      body.inputDecimals <= 18
        ? body.inputDecimals
        : (inputInfo?.decimals ?? (inputMint === SOL_MINT ? 9 : inputMint === USDC_MINT ? 6 : 6));

    const inputPriceUsd =
      inputInfo?.priceUsd ?? (inputMint === USDC_MINT ? 1 : 0);
    const estimatedTradeUsd =
      inputPriceUsd > 0 ? amountUi * inputPriceUsd : 1_000;

    const execution = computeExecutionRisk(
      poolsRes.pools,
      estimatedTradeUsd,
      maxSlippagePct
    );
    const assessment = computeTailRiskAssessment(
      execution,
      null,
      maxSlippagePct
    );

    if (assessment.verdict === "BLOCK" && !overrideRiskGate) {
      return NextResponse.json(
        {
          error:
            assessment.reasons[0] ||
            `TailGuard BLOCKED swap (~$${Math.round(estimatedTradeUsd).toLocaleString("en-US")}): estimated slippage ${execution.estimatedSlippagePct.toFixed(2)}% exceeds ${maxSlippagePct}% guardrail.`,
          riskVerdict: assessment.verdict,
          overallScore: assessment.overallScore,
          maxSafePositionUsd: execution.maxSafePositionUsd,
        },
        { status: 400 }
      );
    }

    const amountAtomic = uiAmountToAtomicBigInt(amountUi, inputDecimals);
    if (amountAtomic <= BigInt(0)) {
      return NextResponse.json(
        { error: "Swap amount converts to zero atomic units." },
        { status: 400 }
      );
    }

    const swap = await buildJupiterSwapTransaction({
      inputMint,
      outputMint,
      amountAtomic: amountAtomic.toString(),
      slippageBps: Math.round(maxSlippagePct * 100),
      userPublicKey,
    });

    return NextResponse.json({
      swapTransaction: swap.swapTransaction,
      outAmount: swap.outAmount,
      priceImpactPct: swap.priceImpactPct,
      routeLabels: swap.routeLabels,
      platformFeeBpsApplied: swap.platformFeeBpsApplied,
      riskVerdict: assessment.verdict,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to build Jupiter swap";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
