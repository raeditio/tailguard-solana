import { SOL_MINT } from "./coingecko";
import type { WalletHoldingInput } from "./types";

export const SPL_TOKEN_PROGRAM_ID =
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID =
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const FALLBACK_RPC_URLS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-rpc.publicnode.com",
] as const;

const BASE58_SOLANA_ADDRESS_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const RPC_TIMEOUT_MS = 10_000;
const MIN_SOL_BALANCE_THRESHOLD = 0.0001;
const LAMPORTS_PER_SOL = 1_000_000_000;

export function isValidSolanaAddress(address: string): boolean {
  if (typeof address !== "string") return false;
  return BASE58_SOLANA_ADDRESS_REGEX.test(address.trim());
}

interface JsonRpcError {
  code?: number;
  message?: string;
}

interface JsonRpcResponse<T> {
  jsonrpc?: string;
  id?: number;
  result?: T;
  error?: JsonRpcError;
}

interface RpcBalanceResult {
  value?: number;
}

interface RpcParsedTokenAccount {
  account?: {
    data?: {
      parsed?: {
        info?: {
          mint?: string;
          tokenAmount?: {
            amount?: string;
            decimals?: number;
            uiAmount?: number | null;
            uiAmountString?: string;
          };
        };
      };
    };
  };
}

interface RpcTokenAccountsResult {
  value?: RpcParsedTokenAccount[];
}

function getRpcUrlCandidates(): string[] {
  const candidates: string[] = [];
  const envRpc = process.env.SOLANA_RPC_URL?.trim();
  if (envRpc) {
    candidates.push(envRpc);
  }
  for (const fallback of FALLBACK_RPC_URLS) {
    if (!candidates.includes(fallback)) {
      candidates.push(fallback);
    }
  }
  return candidates;
}

async function rpcCall<T>(
  rpcUrl: string,
  method: string,
  params: unknown[]
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), RPC_TIMEOUT_MS);

  try {
    const response = await fetch(rpcUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params,
      }),
      cache: "no-store",
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`RPC HTTP ${response.status} ${response.statusText}`);
    }

    const payload = (await response.json()) as JsonRpcResponse<T>;
    if (payload.error) {
      throw new Error(
        `RPC error ${payload.error.code ?? "unknown"}: ${
          payload.error.message ?? "Unknown RPC failure"
        }`
      );
    }

    if (payload.result === undefined) {
      throw new Error(`RPC ${method} returned empty result`);
    }

    return payload.result;
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

function parseTokenUiAmount(tokenAmount: {
  amount?: string;
  decimals?: number;
  uiAmount?: number | null;
  uiAmountString?: string;
}): number {
  if (
    typeof tokenAmount.uiAmount === "number" &&
    Number.isFinite(tokenAmount.uiAmount)
  ) {
    return tokenAmount.uiAmount;
  }
  if (typeof tokenAmount.uiAmountString === "string") {
    const parsed = Number(tokenAmount.uiAmountString);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  if (
    typeof tokenAmount.amount === "string" &&
    typeof tokenAmount.decimals === "number"
  ) {
    const raw = Number(tokenAmount.amount);
    if (Number.isFinite(raw)) {
      return raw / Math.pow(10, tokenAmount.decimals);
    }
  }
  return 0;
}

export async function fetchSolanaWalletHoldings(walletAddress: string): Promise<{
  walletAddress: string;
  rpcUrl: string;
  solBalance: number;
  holdings: WalletHoldingInput[];
}> {
  const cleanAddress = walletAddress.trim();
  if (!isValidSolanaAddress(cleanAddress)) {
    throw new Error(`Invalid Solana wallet address: "${walletAddress}"`);
  }

  const rpcCandidates = getRpcUrlCandidates();
  const errors: string[] = [];

  for (const rpcUrl of rpcCandidates) {
    try {
      const [balanceRes, splRes, token2022Res] = await Promise.all([
        rpcCall<RpcBalanceResult>(rpcUrl, "getBalance", [
          cleanAddress,
          { commitment: "confirmed" },
        ]),
        rpcCall<RpcTokenAccountsResult>(rpcUrl, "getParsedTokenAccountsByOwner", [
          cleanAddress,
          { programId: SPL_TOKEN_PROGRAM_ID },
          { encoding: "jsonParsed", commitment: "confirmed" },
        ]),
        rpcCall<RpcTokenAccountsResult>(rpcUrl, "getParsedTokenAccountsByOwner", [
          cleanAddress,
          { programId: TOKEN_2022_PROGRAM_ID },
          { encoding: "jsonParsed", commitment: "confirmed" },
        ]),
      ]);

      const lamports =
        typeof balanceRes.value === "number" && Number.isFinite(balanceRes.value)
          ? balanceRes.value
          : 0;
      const solBalance = lamports / LAMPORTS_PER_SOL;

      const aggregated = new Map<string, WalletHoldingInput>();

      const allAccounts = [
        ...(Array.isArray(splRes.value) ? splRes.value : []),
        ...(Array.isArray(token2022Res.value) ? token2022Res.value : []),
      ];

      for (const item of allAccounts) {
        const info = item.account?.data?.parsed?.info;
        const mint = info?.mint?.trim();
        const tokenAmount = info?.tokenAmount;
        if (!mint || !tokenAmount) continue;

        const decimals =
          typeof tokenAmount.decimals === "number" &&
          Number.isFinite(tokenAmount.decimals)
            ? tokenAmount.decimals
            : 0;
        const uiAmount = parseTokenUiAmount(tokenAmount);

        if (uiAmount <= 0) continue;
        // Filter out standard single-edition NFTs
        if (decimals === 0 && uiAmount === 1) continue;

        const existing = aggregated.get(mint);
        if (existing) {
          existing.uiAmount += uiAmount;
        } else {
          aggregated.set(mint, {
            mint,
            uiAmount,
            decimals,
          });
        }
      }

      // Include native SOL under SOL_MINT if above dust threshold (merging any wSOL)
      if (solBalance > MIN_SOL_BALANCE_THRESHOLD) {
        const existingSol = aggregated.get(SOL_MINT);
        if (existingSol) {
          existingSol.uiAmount += solBalance;
          existingSol.symbol = "SOL";
          existingSol.name = "Solana";
          existingSol.decimals = 9;
        } else {
          aggregated.set(SOL_MINT, {
            mint: SOL_MINT,
            symbol: "SOL",
            name: "Solana",
            uiAmount: solBalance,
            decimals: 9,
          });
        }
      }

      // Final safeguard against NFT accounts that summed to 1 with 0 decimals
      const holdings = Array.from(aggregated.values())
        .filter(
          (h) =>
            h.uiAmount > 0 && !(h.decimals === 0 && h.uiAmount === 1)
        )
        .sort((a, b) => {
          if (a.mint === SOL_MINT) return -1;
          if (b.mint === SOL_MINT) return 1;
          return b.uiAmount - a.uiAmount;
        });

      return {
        walletAddress: cleanAddress,
        rpcUrl,
        solBalance,
        holdings,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      errors.push(`${rpcUrl}: ${msg}`);
    }
  }

  throw new Error(
    `Failed to fetch Solana wallet holdings across all RPC endpoints (${errors.join(
      "; "
    )})`
  );
}
