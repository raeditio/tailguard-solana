import { SOL_MINT, USDC_MINT, getMultiTokenInfo } from "./coingecko";
import { isValidSolanaAddress } from "./solana";
import type { JupiterComparison } from "./types";

const JUPITER_QUOTE_URL = "https://api.jup.ag/swap/v1/quote";
const JUPITER_SWAP_URL = "https://api.jup.ag/swap/v1/swap";
const JUPITER_TIMEOUT_MS = 10_000;
const USDC_DECIMALS = 6;
const SOL_DECIMALS = 9;

export interface JupiterFeeConfig {
  platformFeeBps: number;
  feeAccountUsdc: string | null;
  feeAccountSol: string | null;
  feeAccountDefault: string | null;
}

export function getJupiterFeeConfig(): JupiterFeeConfig {
  const rawBps = Number(process.env.JUPITER_PLATFORM_FEE_BPS ?? "0");
  const platformFeeBps = Number.isFinite(rawBps)
    ? Math.max(0, Math.min(200, Math.floor(rawBps)))
    : 0;

  const parseValid = (val: string | undefined): string | null => {
    const trimmed = val?.trim() ?? "";
    return trimmed && isValidSolanaAddress(trimmed) ? trimmed : null;
  };

  return {
    platformFeeBps,
    feeAccountUsdc: parseValid(process.env.JUPITER_FEE_ACCOUNT_USDC),
    feeAccountSol: parseValid(process.env.JUPITER_FEE_ACCOUNT_SOL),
    feeAccountDefault: parseValid(process.env.JUPITER_FEE_ACCOUNT),
  };
}

export function resolveFeeAccountForMint(outputMint: string): string | null {
  const cfg = getJupiterFeeConfig();
  if (outputMint === USDC_MINT && cfg.feeAccountUsdc) {
    return cfg.feeAccountUsdc;
  }
  if (outputMint === SOL_MINT && cfg.feeAccountSol) {
    return cfg.feeAccountSol;
  }
  return cfg.feeAccountDefault;
}

interface JupiterRoutePlanStep {
  swapInfo?: {
    ammKey?: string;
    label?: string;
    inputMint?: string;
    outputMint?: string;
    inAmount?: string;
    outAmount?: string;
  };
  percent?: number;
}

interface JupiterQuoteResponse {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold?: string;
  swapMode?: string;
  slippageBps?: number;
  priceImpactPct?: string;
  swapUsdValue?: string;
  routePlan?: JupiterRoutePlanStep[];
  error?: string;
  message?: string;
}

interface JupiterSwapResponse {
  swapTransaction?: string;
  lastValidBlockHeight?: number;
  error?: string;
  message?: string;
}

function getJupiterHeaders(includeJsonContentType = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (includeJsonContentType) {
    headers["Content-Type"] = "application/json";
  }
  const apiKey = process.env.JUPITER_API_KEY?.trim();
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  }
  return headers;
}

/**
 * Converts a positive floating-point token UI amount into atomic integer units
 * using BigInt arithmetic so high-decimal or micro-priced tokens never overflow
 * Number.MAX_SAFE_INTEGER.
 */
export function uiAmountToAtomicBigInt(uiAmount: number, decimals: number): bigint {
  if (!Number.isFinite(uiAmount) || uiAmount <= 0) {
    return BigInt(0);
  }
  const safeDecimals = Math.max(0, Math.min(18, Math.floor(decimals)));

  const expStr = uiAmount.toExponential(15);
  const [mantissaPart, expPart] = expStr.split("e");
  const exponent = Number.parseInt(expPart ?? "0", 10);
  const digitsOnly = mantissaPart.replace(".", "");
  const fracDigitsInMantissa = mantissaPart.includes(".")
    ? mantissaPart.length - mantissaPart.indexOf(".") - 1
    : 0;

  // Value = BigInt(digitsOnly) * 10^(exponent - fracDigitsInMantissa + safeDecimals)
  const netShift = exponent - fracDigitsInMantissa + safeDecimals;

  if (netShift >= 0) {
    return BigInt(digitsOnly) * BigInt(10) ** BigInt(netShift);
  }

  const divisorShift = -netShift;
  if (divisorShift >= digitsOnly.length) {
    return BigInt(0);
  }

  const integerPart = digitsOnly.slice(0, digitsOnly.length - divisorShift);
  return integerPart ? BigInt(integerPart) : BigInt(0);
}

function extractRouteLabels(routePlan?: JupiterRoutePlanStep[]): string[] {
  if (!Array.isArray(routePlan)) return [];
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const step of routePlan) {
    const label = step.swapInfo?.label?.trim();
    if (label && !seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  }
  return labels;
}

function parseJupiterPriceImpactPct(raw: string | undefined): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return null;
  // Jupiter returns priceImpactPct as a decimal fraction (e.g., "0.0125" = 1.25%)
  return Math.round(Math.abs(parsed) * 100 * 10_000) / 10_000;
}

async function fetchJupiterQuote(params: {
  inputMint: string;
  outputMint: string;
  amountAtomic: string;
  slippageBps: number;
  platformFeeBps?: number;
}): Promise<JupiterQuoteResponse> {
  const url = new URL(JUPITER_QUOTE_URL);
  url.searchParams.set("inputMint", params.inputMint);
  url.searchParams.set("outputMint", params.outputMint);
  url.searchParams.set("amount", params.amountAtomic);
  url.searchParams.set("slippageBps", String(Math.max(1, Math.floor(params.slippageBps))));
  if (params.platformFeeBps && params.platformFeeBps > 0) {
    url.searchParams.set("platformFeeBps", String(Math.floor(params.platformFeeBps)));
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), JUPITER_TIMEOUT_MS);

  try {
    const response = await fetch(url.toString(), {
      method: "GET",
      headers: getJupiterHeaders(false),
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const text = await response.text();
    let parsed: JupiterQuoteResponse | null = null;
    try {
      parsed = JSON.parse(text) as JupiterQuoteResponse;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const detail =
        parsed?.error || parsed?.message || text.slice(0, 200) || response.statusText;
      throw new Error(`Jupiter quote HTTP ${response.status}: ${detail}`);
    }

    if (!parsed || !parsed.outAmount) {
      throw new Error(
        parsed?.error || parsed?.message || "Jupiter quote returned no route"
      );
    }

    return parsed;
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

export async function getJupiterSellQuoteComparison(params: {
  tokenMint: string;
  tokenDecimals: number;
  tokenSpotPriceUsd: number;
  tradeSizeUsd: number;
  slippageBps?: number;
}): Promise<JupiterComparison> {
  const {
    tokenMint,
    tokenDecimals,
    tokenSpotPriceUsd,
    tradeSizeUsd,
    slippageBps = 300,
  } = params;

  const outputMint = tokenMint === USDC_MINT ? SOL_MINT : USDC_MINT;
  const unavailableBase: JupiterComparison = {
    available: false,
    inputMint: tokenMint,
    outputMint,
    tradeSizeUsd,
    quotedPriceImpactPct: null,
    expectedOutUsd: null,
    coingeckoSpotMidUsd:
      Number.isFinite(tradeSizeUsd) && tradeSizeUsd > 0 ? tradeSizeUsd : null,
    spotVsRouteDiffPct: null,
    routeLabels: [],
  };

  if (
    !tokenMint ||
    !Number.isFinite(tradeSizeUsd) ||
    tradeSizeUsd <= 0 ||
    !Number.isFinite(tokenSpotPriceUsd) ||
    tokenSpotPriceUsd <= 0
  ) {
    return {
      ...unavailableBase,
      error: "Invalid spot price or trade size for Jupiter quote",
    };
  }

  const inputUiAmount = tradeSizeUsd / tokenSpotPriceUsd;
  const amountAtomic = uiAmountToAtomicBigInt(inputUiAmount, tokenDecimals);

  if (amountAtomic <= BigInt(0)) {
    return {
      ...unavailableBase,
      error: "Trade size converts to zero atomic units",
    };
  }

  try {
    const quote = await fetchJupiterQuote({
      inputMint: tokenMint,
      outputMint,
      amountAtomic: amountAtomic.toString(),
      slippageBps,
    });

    const quotedPriceImpactPct = parseJupiterPriceImpactPct(quote.priceImpactPct);
    const routeLabels = extractRouteLabels(quote.routePlan);

    let expectedOutUsd: number | null = null;
    if (outputMint === USDC_MINT) {
      const outRaw = Number(quote.outAmount);
      if (Number.isFinite(outRaw) && outRaw >= 0) {
        expectedOutUsd = outRaw / Math.pow(10, USDC_DECIMALS);
      }
    } else {
      // Output is SOL (when selling USDC); value SOL proceeds in USD
      const outSol = Number(quote.outAmount) / Math.pow(10, SOL_DECIMALS);
      if (Number.isFinite(outSol) && outSol > 0) {
        try {
          const { tokens } = await getMultiTokenInfo([SOL_MINT]);
          const solPriceUsd = tokens[SOL_MINT]?.priceUsd ?? 0;
          if (solPriceUsd > 0) {
            expectedOutUsd = outSol * solPriceUsd;
          }
        } catch {
          // Fall back to Jupiter's swapUsdValue if SOL price lookup fails
        }
      }
      if (expectedOutUsd === null && quote.swapUsdValue) {
        const swapUsd = Number(quote.swapUsdValue);
        if (Number.isFinite(swapUsd) && swapUsd > 0) {
          expectedOutUsd = swapUsd;
        }
      }
    }

    const coingeckoSpotMidUsd = tradeSizeUsd;
    const spotVsRouteDiffPct =
      expectedOutUsd !== null && coingeckoSpotMidUsd > 0
        ? Math.round(
            (((expectedOutUsd - coingeckoSpotMidUsd) / coingeckoSpotMidUsd) * 100) *
              10_000
          ) / 10_000
        : null;

    return {
      available: true,
      inputMint: tokenMint,
      outputMint,
      tradeSizeUsd,
      quotedPriceImpactPct,
      expectedOutUsd:
        expectedOutUsd !== null
          ? Math.round(expectedOutUsd * 100) / 100
          : null,
      coingeckoSpotMidUsd: Math.round(coingeckoSpotMidUsd * 100) / 100,
      spotVsRouteDiffPct,
      routeLabels,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch Jupiter quote";
    return {
      ...unavailableBase,
      error: message,
    };
  }
}

export async function buildJupiterSwapTransaction(params: {
  inputMint: string;
  outputMint: string;
  amountAtomic: string;
  slippageBps: number;
  userPublicKey: string;
  platformFeeBps?: number;
  feeAccount?: string;
}): Promise<{
  swapTransaction: string;
  outAmount: string;
  priceImpactPct: number;
  routeLabels: string[];
  platformFeeBpsApplied: number;
}> {
  const feeCfg = getJupiterFeeConfig();
  const candidateFeeBps =
    params.platformFeeBps !== undefined
      ? Math.max(0, Math.min(200, Math.floor(params.platformFeeBps)))
      : feeCfg.platformFeeBps;
  const candidateFeeAccount =
    params.feeAccount?.trim() && isValidSolanaAddress(params.feeAccount.trim())
      ? params.feeAccount.trim()
      : resolveFeeAccountForMint(params.outputMint);

  const platformFeeBpsApplied =
    candidateFeeBps > 0 && candidateFeeAccount ? candidateFeeBps : 0;
  const effectiveFeeAccount =
    platformFeeBpsApplied > 0 ? candidateFeeAccount : null;

  const quote = await fetchJupiterQuote({
    inputMint: params.inputMint,
    outputMint: params.outputMint,
    amountAtomic: params.amountAtomic,
    slippageBps: params.slippageBps,
    platformFeeBps: platformFeeBpsApplied > 0 ? platformFeeBpsApplied : undefined,
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), JUPITER_TIMEOUT_MS);

  try {
    const swapPayload: Record<string, unknown> = {
      quoteResponse: quote,
      userPublicKey: params.userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: "auto",
    };
    if (effectiveFeeAccount && platformFeeBpsApplied > 0) {
      swapPayload.feeAccount = effectiveFeeAccount;
    }

    const response = await fetch(JUPITER_SWAP_URL, {
      method: "POST",
      headers: getJupiterHeaders(true),
      body: JSON.stringify(swapPayload),
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const text = await response.text();
    let parsed: JupiterSwapResponse | null = null;
    try {
      parsed = JSON.parse(text) as JupiterSwapResponse;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const detail =
        parsed?.error || parsed?.message || text.slice(0, 200) || response.statusText;
      throw new Error(`Jupiter swap build HTTP ${response.status}: ${detail}`);
    }

    if (!parsed?.swapTransaction) {
      throw new Error(
        parsed?.error ||
          parsed?.message ||
          "Jupiter swap response did not contain a serialized transaction"
      );
    }

    return {
      swapTransaction: parsed.swapTransaction,
      outAmount: String(quote.outAmount),
      priceImpactPct: parseJupiterPriceImpactPct(quote.priceImpactPct) ?? 0,
      routeLabels: extractRouteLabels(quote.routePlan),
      platformFeeBpsApplied,
    };
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}
