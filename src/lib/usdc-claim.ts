export const SOLANA_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const BASE_USDC_CONTRACT = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const USDC_DECIMALS = 6;

export interface PrepaidConfig {
  minPriceUsdc: number;
  durationDays: number;
}

export function getPrepaidConfig(): PrepaidConfig {
  const rawPrice = Number(process.env.TAILGUARD_PREPAID_PRICE_USDC ?? "5");
  const minPriceUsdc =
    Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : 5;

  const rawDays = Number(process.env.TAILGUARD_PREPAID_DURATION_DAYS ?? "30");
  const durationDays =
    Number.isFinite(rawDays) && rawDays >= 1
      ? Math.min(3650, Math.floor(rawDays))
      : 30;

  return { minPriceUsdc, durationDays };
}

export interface EvmLogEntry {
  address?: string;
  topics?: string[];
  data?: string;
}

export function extractBaseUsdcTransferAmount(
  logs: EvmLogEntry[] | null | undefined,
  expectedRecipientLower: string
): number {
  if (!Array.isArray(logs) || !expectedRecipientLower) return 0;
  const target = expectedRecipientLower.trim().toLowerCase();
  const baseUsdcLower = BASE_USDC_CONTRACT.toLowerCase();
  let totalRaw = BigInt(0);

  for (const log of logs) {
    if (!log || typeof log.address !== "string") continue;
    if (log.address.toLowerCase() !== baseUsdcLower) continue;
    if (!Array.isArray(log.topics) || log.topics.length < 3) continue;
    if (log.topics[0]?.toLowerCase() !== ERC20_TRANSFER_TOPIC) continue;

    const toTopic = log.topics[2]?.toLowerCase() ?? "";
    if (!toTopic.startsWith("0x") || toTopic.length < 42) continue;
    const toAddress = `0x${toTopic.slice(-40)}`;
    if (toAddress !== target) continue;

    try {
      const amountRaw = BigInt(log.data ?? "0x0");
      if (amountRaw > BigInt(0)) {
        totalRaw += amountRaw;
      }
    } catch {
      // Ignore malformed log data
    }
  }

  return Number(totalRaw) / Math.pow(10, USDC_DECIMALS);
}

export interface SolanaTokenBalanceEntry {
  accountIndex?: number;
  mint?: string;
  owner?: string;
  uiTokenAmount?: {
    amount?: string;
    decimals?: number;
    uiAmount?: number | null;
    uiAmountString?: string;
  };
}

export interface SolanaTransactionResult {
  meta?: {
    err?: unknown;
    preTokenBalances?: SolanaTokenBalanceEntry[];
    postTokenBalances?: SolanaTokenBalanceEntry[];
  } | null;
}

export function extractSolanaUsdcTransferAmount(
  txResult: SolanaTransactionResult | null | undefined,
  expectedOwner: string
): number {
  const meta = txResult?.meta;
  if (!meta || meta.err !== null && meta.err !== undefined) return 0;
  const ownerClean = expectedOwner.trim();
  if (!ownerClean) return 0;

  const preMap = new Map<number, number>();
  for (const entry of meta.preTokenBalances ?? []) {
    if (
      entry.mint === SOLANA_USDC_MINT &&
      entry.owner === ownerClean &&
      typeof entry.accountIndex === "number"
    ) {
      const raw = Number(entry.uiTokenAmount?.amount ?? "0");
      if (Number.isFinite(raw)) {
        preMap.set(entry.accountIndex, raw);
      }
    }
  }

  let netRaw = 0;
  for (const entry of meta.postTokenBalances ?? []) {
    if (
      entry.mint === SOLANA_USDC_MINT &&
      entry.owner === ownerClean &&
      typeof entry.accountIndex === "number"
    ) {
      const postRaw = Number(entry.uiTokenAmount?.amount ?? "0");
      const preRaw = preMap.get(entry.accountIndex) ?? 0;
      if (Number.isFinite(postRaw) && postRaw > preRaw) {
        netRaw += postRaw - preRaw;
      }
    }
  }

  return netRaw / Math.pow(10, USDC_DECIMALS);
}

export function validateWebhookUrl(rawUrl: string): {
  valid: boolean;
  reason?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: "Invalid webhook URL." };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, reason: "Webhook URL must use https://." };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return {
      valid: false,
      reason: "Webhook URL hostname is restricted (private/local network).",
    };
  }

  return { valid: true };
}
