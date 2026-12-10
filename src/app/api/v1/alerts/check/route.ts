import { NextRequest, NextResponse } from "next/server";
import { getTokenPools, getTrendingSolanaPools } from "@/lib/coingecko";
import {
  computeExecutionRisk,
  computeTailRiskAssessment,
} from "@/lib/risk-engine";
import { isValidSolanaAddress } from "@/lib/solana";
import { verifySubscriberApiKey } from "@/lib/subscriptions";
import { validateWebhookUrl } from "@/lib/usdc-claim";

export const dynamic = "force-dynamic";

interface AlertCheckBody {
  mints?: string[];
  maxRiskScore?: number;
  tradeSizeUsd?: number;
  maxSlippagePct?: number;
  webhookUrl?: string;
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = request.headers.get("x-tailguard-api-key");
    const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
    const authHeader = request.headers.get("authorization")?.trim() ?? "";

    const keyCheck = verifySubscriberApiKey(apiKey);
    const cronAuthorized =
      Boolean(cronSecret) && authHeader === `Bearer ${cronSecret}`;

    if (!keyCheck.valid && !cronAuthorized) {
      return NextResponse.json(
        {
          error:
            "Unauthorized. Provide a valid x-tailguard-api-key or CRON_SECRET Bearer token.",
        },
        { status: 401 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as AlertCheckBody;
    const maxRiskScore = Math.min(
      Math.max(Number(body.maxRiskScore ?? 60) || 60, 1),
      100
    );
    const tradeSizeUsd = Math.min(
      Math.max(Number(body.tradeSizeUsd ?? 10_000) || 10_000, 100),
      5_000_000
    );
    const maxSlippagePct = Math.min(
      Math.max(Number(body.maxSlippagePct ?? 2) || 2, 0.3),
      25
    );

    const webhookUrl = body.webhookUrl?.trim() ?? "";
    if (webhookUrl) {
      const check = validateWebhookUrl(webhookUrl);
      if (!check.valid) {
        return NextResponse.json(
          { error: check.reason || "Invalid webhookUrl." },
          { status: 400 }
        );
      }
    }

    let targetMints: Array<{ mint: string; symbol?: string }> = [];
    if (Array.isArray(body.mints) && body.mints.length > 0) {
      targetMints = body.mints
        .map((m) => m.trim())
        .filter((m) => isValidSolanaAddress(m))
        .slice(0, 5)
        .map((mint) => ({ mint }));
    } else {
      const trending = await getTrendingSolanaPools("24h", 1);
      const seen = new Set<string>();
      for (const pool of trending.pools) {
        const mint = pool.baseToken.mint;
        if (!seen.has(mint)) {
          seen.add(mint);
          targetMints.push({ mint, symbol: pool.baseToken.symbol });
        }
        if (targetMints.length >= 5) break;
      }
    }

    const alerts: Array<{
      mint: string;
      symbol: string;
      overallScore: number;
      grade: string;
      verdict: string;
      estimatedSlippagePct: number;
      totalLiquidityUsd: number;
      reasons: string[];
    }> = [];

    for (const item of targetMints) {
      try {
        const poolsRes = await getTokenPools(item.mint, 6);
        const execution = computeExecutionRisk(
          poolsRes.pools,
          tradeSizeUsd,
          maxSlippagePct
        );
        const assessment = computeTailRiskAssessment(
          execution,
          null,
          maxSlippagePct
        );

        if (
          assessment.overallScore >= maxRiskScore ||
          assessment.verdict === "CAUTION" ||
          assessment.verdict === "BLOCK"
        ) {
          alerts.push({
            mint: item.mint,
            symbol:
              item.symbol ||
              poolsRes.pools[0]?.baseToken.symbol ||
              item.mint.slice(0, 6),
            overallScore: Math.round(assessment.overallScore * 10) / 10,
            grade: assessment.grade,
            verdict: assessment.verdict,
            estimatedSlippagePct:
              Math.round(execution.estimatedSlippagePct * 100) / 100,
            totalLiquidityUsd: Math.round(execution.totalLiquidityUsd),
            reasons: assessment.reasons.slice(0, 3),
          });
        }
      } catch {
        // Continue checking remaining mints
      }
    }

    let webhookDelivered = false;
    if (webhookUrl && alerts.length > 0) {
      const summaryLines = alerts.map(
        (a) =>
          `• **${a.symbol}** (${a.mint.slice(0, 6)}…) — **${a.verdict}** (${a.overallScore}/100, Grade ${a.grade}, Slip ${a.estimatedSlippagePct}%, TVL $${a.totalLiquidityUsd.toLocaleString("en-US")})`
      );
      const text = `TailGuard Risk Alert (${alerts.length} flagged at $${tradeSizeUsd.toLocaleString("en-US")}):\n${summaryLines.join("\n")}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5_000);
      try {
        const res = await fetch(webhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: text,
            text,
            alerts,
          }),
          signal: controller.signal,
        });
        webhookDelivered = res.ok;
      } catch {
        webhookDelivered = false;
      } finally {
        clearTimeout(timeoutId);
      }
    }

    return NextResponse.json({
      checkedCount: targetMints.length,
      alertCount: alerts.length,
      webhookDelivered,
      alerts,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to run risk alert check";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
