import type {
  CoinGeckoTier,
  OhlcvCandle,
  PoolSnapshot,
  TokenMetadata,
} from "./types";

export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const COINGECKO_PRO_BASE_URL = "https://pro-api.coingecko.com/api/v3/onchain";
const COINGECKO_DEMO_BASE_URL = "https://api.coingecko.com/api/v3/onchain";
const GECKOTERMINAL_PUBLIC_BASE_URL = "https://api.geckoterminal.com/api/v2";

const RETRY_DELAYS_MS = [3000, 7000, 12000] as const;
const FETCH_TIMEOUT_MS = 15_000;
const TRENDING_TTL_MS = 90_000;
const TOKEN_POOLS_TTL_MS = 120_000;
const MULTI_TOKEN_TTL_MS = 120_000;
const OHLCV_TTL_MS = 300_000;
const SOL_BENCHMARK_TTL_MS = 900_000;
const MAX_CACHE_ENTRIES = 500;
const MULTI_TOKEN_BATCH_SIZE = 30;
const CANONICAL_SOL_USDC_POOL = "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE";

const TIER_MIN_INTERVAL_MS: Record<CoinGeckoTier, number> = {
  "coingecko-pro": 0,
  "coingecko-demo": 300,
  "geckoterminal-public": 2100,
};

let tierPacerTail: Promise<void> = Promise.resolve();
let lastPublicRequestAt = 0;

async function paceTierRequest(tier: CoinGeckoTier): Promise<void> {
  const minInterval = TIER_MIN_INTERVAL_MS[tier];
  if (minInterval <= 0) return;

  const prev = tierPacerTail;
  let release!: () => void;
  tierPacerTail = new Promise<void>((resolve) => {
    release = resolve;
  });

  await prev;
  try {
    const waitMs = Math.max(0, lastPublicRequestAt + minInterval - Date.now());
    if (waitMs > 0) {
      await sleep(waitMs);
    }
    lastPublicRequestAt = Date.now();
  } finally {
    release();
  }
}

export interface MultiTokenInfo {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  imageUrl: string | null;
  priceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  totalReserveUsd: number;
  volume24hUsd: number;
  topPoolAddress: string | null;
}

interface CacheEntry {
  expiresAt: number;
  data: unknown;
}

const ttlCache = new Map<string, CacheEntry>();
let cacheHits = 0;
let cacheMisses = 0;

function getCached<T>(key: string): T | undefined {
  const entry = ttlCache.get(key);
  if (!entry) {
    cacheMisses += 1;
    return undefined;
  }
  if (Date.now() >= entry.expiresAt) {
    ttlCache.delete(key);
    cacheMisses += 1;
    return undefined;
  }
  cacheHits += 1;
  return entry.data as T;
}

function setCached(key: string, data: unknown, ttlMs: number): void {
  const now = Date.now();
  if (ttlCache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of ttlCache.entries()) {
      if (now >= v.expiresAt) {
        ttlCache.delete(k);
      }
    }
    if (ttlCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = ttlCache.keys().next().value;
      if (oldestKey !== undefined) {
        ttlCache.delete(oldestKey);
      }
    }
  }
  ttlCache.set(key, { expiresAt: now + ttlMs, data });
}

export function getCacheStats(): {
  totalEntries: number;
  activeEntries: number;
  hits: number;
  misses: number;
} {
  const now = Date.now();
  let activeEntries = 0;
  for (const entry of ttlCache.values()) {
    if (now < entry.expiresAt) {
      activeEntries += 1;
    }
  }
  return {
    totalEntries: ttlCache.size,
    activeEntries,
    hits: cacheHits,
    misses: cacheMisses,
  };
}

export function getCoinGeckoTier(): CoinGeckoTier {
  if (process.env.COINGECKO_PRO_API_KEY?.trim()) {
    return "coingecko-pro";
  }
  if (process.env.COINGECKO_DEMO_API_KEY?.trim()) {
    return "coingecko-demo";
  }
  return "geckoterminal-public";
}

function getTierRequestConfig(tier: CoinGeckoTier): {
  baseUrl: string;
  headers: Record<string, string>;
} {
  if (tier === "coingecko-pro") {
    const proKey = process.env.COINGECKO_PRO_API_KEY?.trim() ?? "";
    return {
      baseUrl: COINGECKO_PRO_BASE_URL,
      headers: {
        Accept: "application/json",
        "x-cg-pro-api-key": proKey,
      },
    };
  }
  if (tier === "coingecko-demo") {
    const demoKey = process.env.COINGECKO_DEMO_API_KEY?.trim() ?? "";
    return {
      baseUrl: COINGECKO_DEMO_BASE_URL,
      headers: {
        Accept: "application/json",
        "x-cg-demo-api-key": demoKey,
      },
    };
  }
  return {
    baseUrl: GECKOTERMINAL_PUBLIC_BASE_URL,
    headers: {
      Accept: "application/json;version=20230203",
    },
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetryForTier<T>(
  tier: CoinGeckoTier,
  pathAndQuery: string
): Promise<{ ok: true; data: T } | { ok: false; status: number; message: string }> {
  const { baseUrl, headers } = getTierRequestConfig(tier);
  const url = `${baseUrl}${pathAndQuery}`;

  let lastStatus = 0;
  let lastMessage = "Unknown upstream error";

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    await paceTierRequest(tier);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: "GET",
        headers,
        cache: "no-store",
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const json = (await response.json()) as T;
        return { ok: true, data: json };
      }

      lastStatus = response.status;
      let errBody = "";
      try {
        errBody = (await response.text()).slice(0, 240);
      } catch {
        errBody = response.statusText;
      }
      lastMessage = `HTTP ${response.status} from ${tier}: ${errBody || response.statusText}`;

      if (response.status === 429 && attempt < RETRY_DELAYS_MS.length) {
        const retryAfterHeader = response.headers.get("retry-after");
        const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
        const backoffMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(Math.round(retryAfterSec * 1000), 10_000)
            : RETRY_DELAYS_MS[attempt];
        await sleep(backoffMs);
        continue;
      }

      return { ok: false, status: lastStatus, message: lastMessage };
    } catch (err) {
      clearTimeout(timeoutId);
      lastStatus = 0;
      lastMessage =
        err instanceof Error
          ? `Network error (${tier}): ${err.message}`
          : `Network error (${tier})`;

      if (attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      return { ok: false, status: lastStatus, message: lastMessage };
    }
  }

  return { ok: false, status: lastStatus, message: lastMessage };
}

async function fetchOnchainJson<T>(
  pathAndQuery: string,
  options?: { forcePublicFallbackForDemo?: boolean }
): Promise<{ data: T; tier: CoinGeckoTier }> {
  let primaryTier = getCoinGeckoTier();

  if (options?.forcePublicFallbackForDemo && primaryTier === "coingecko-demo") {
    primaryTier = "geckoterminal-public";
  }

  const primaryResult = await fetchWithRetryForTier<T>(primaryTier, pathAndQuery);
  if (primaryResult.ok) {
    return { data: primaryResult.data, tier: primaryTier };
  }

  const shouldFallbackToPublic =
    primaryTier !== "geckoterminal-public" &&
    (primaryResult.status === 401 ||
      primaryResult.status === 403 ||
      primaryResult.status === 429 ||
      primaryResult.status === 0);

  if (shouldFallbackToPublic) {
    const fallbackResult = await fetchWithRetryForTier<T>(
      "geckoterminal-public",
      pathAndQuery
    );
    if (fallbackResult.ok) {
      return { data: fallbackResult.data, tier: "geckoterminal-public" };
    }
    throw new Error(
      `CoinGecko/GeckoTerminal request failed (${primaryResult.message}; fallback: ${fallbackResult.message})`
    );
  }

  throw new Error(primaryResult.message);
}

function parseNum(value: unknown, fallback = 0): number {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : fallback;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function parseNullableNum(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  const parsed = parseNum(value, Number.NaN);
  return Number.isFinite(parsed) ? parsed : null;
}

function stripSolanaPrefix(id: string | undefined | null): string {
  if (!id) return "";
  return id.startsWith("solana_") ? id.slice("solana_".length) : id;
}

function sanitizeImageUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed === "missing.png") return null;
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    return null;
  }
  return trimmed;
}

function computePoolAgeDays(createdAt: string | null): number | null {
  if (!createdAt) return null;
  const ts = Date.parse(createdAt);
  if (!Number.isFinite(ts)) return null;
  const diffMs = Date.now() - ts;
  if (diffMs < 0) return 0;
  return Math.round((diffMs / 86_400_000) * 100) / 100;
}

function formatDexName(dexId: string): string {
  if (!dexId) return "Unknown DEX";
  return dexId
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

interface JsonApiRelationshipRef {
  id: string;
  type: string;
}

interface JsonApiIncludedResource {
  id: string;
  type: string;
  attributes?: Record<string, unknown>;
}

interface JsonApiPoolResource {
  id: string;
  type: string;
  attributes?: {
    name?: string;
    address?: string;
    base_token_price_usd?: string | number | null;
    quote_token_price_usd?: string | number | null;
    pool_created_at?: string | null;
    fdv_usd?: string | number | null;
    market_cap_usd?: string | number | null;
    reserve_in_usd?: string | number | null;
    price_change_percentage?: {
      h1?: string | number | null;
      h24?: string | number | null;
    };
    volume_usd?: {
      h1?: string | number | null;
      h24?: string | number | null;
    };
    transactions?: {
      h24?: {
        buys?: number | string | null;
        sells?: number | string | null;
        buyers?: number | string | null;
        sellers?: number | string | null;
      };
    };
  };
  relationships?: {
    base_token?: { data?: JsonApiRelationshipRef | null };
    quote_token?: { data?: JsonApiRelationshipRef | null };
    dex?: { data?: JsonApiRelationshipRef | null };
  };
}

interface JsonApiPoolListResponse {
  data?: JsonApiPoolResource[];
  included?: JsonApiIncludedResource[];
}

interface JsonApiTokenResource {
  id: string;
  type: string;
  attributes?: {
    address?: string;
    name?: string;
    symbol?: string;
    decimals?: number | string | null;
    image_url?: string | null;
    coingecko_coin_id?: string | null;
    price_usd?: string | number | null;
    fdv_usd?: string | number | null;
    market_cap_usd?: string | number | null;
    total_reserve_in_usd?: string | number | null;
    volume_usd?: {
      h24?: string | number | null;
    };
  };
  relationships?: {
    top_pools?: {
      data?: JsonApiRelationshipRef[];
    };
  };
}

interface JsonApiMultiTokenResponse {
  data?: JsonApiTokenResource[];
  included?: JsonApiIncludedResource[];
}

interface JsonApiOhlcvResponse {
  data?: {
    id?: string;
    type?: string;
    attributes?: {
      ohlcv_list?: unknown[][];
    };
  };
}

function buildIncludedMap(
  included?: JsonApiIncludedResource[]
): Map<string, JsonApiIncludedResource> {
  const map = new Map<string, JsonApiIncludedResource>();
  if (!Array.isArray(included)) return map;
  for (const item of included) {
    if (item && item.type && item.id) {
      map.set(`${item.type}:${item.id}`, item);
    }
  }
  return map;
}

function resolveTokenMetadata(
  ref: JsonApiRelationshipRef | null | undefined,
  includedMap: Map<string, JsonApiIncludedResource>,
  fallbackSymbol: string
): TokenMetadata {
  const refId = ref?.id ?? "";
  const included = refId ? includedMap.get(`token:${refId}`) : undefined;
  const attrs = included?.attributes ?? {};

  const mint =
    (typeof attrs.address === "string" && attrs.address.trim()) ||
    stripSolanaPrefix(refId);
  const symbol =
    (typeof attrs.symbol === "string" && attrs.symbol.trim()) ||
    fallbackSymbol ||
    (mint ? mint.slice(0, 6) : "UNKNOWN");
  const name =
    (typeof attrs.name === "string" && attrs.name.trim()) || symbol;
  const defaultDecimals = mint === SOL_MINT ? 9 : 6;
  const parsedDecimals = parseNum(attrs.decimals, defaultDecimals);
  const decimals =
    Number.isInteger(parsedDecimals) && parsedDecimals >= 0 && parsedDecimals <= 18
      ? parsedDecimals
      : defaultDecimals;

  const coingeckoCoinId =
    typeof attrs.coingecko_coin_id === "string" && attrs.coingecko_coin_id.trim()
      ? attrs.coingecko_coin_id.trim()
      : null;

  return {
    mint,
    symbol,
    name,
    decimals,
    imageUrl: sanitizeImageUrl(attrs.image_url),
    coingeckoCoinId,
  };
}

function parsePoolSnapshots(doc: JsonApiPoolListResponse): PoolSnapshot[] {
  const resources = Array.isArray(doc.data) ? doc.data : [];
  const includedMap = buildIncludedMap(doc.included);
  const pools: PoolSnapshot[] = [];

  for (const resource of resources) {
    const attrs = resource.attributes ?? {};
    const poolAddress =
      (typeof attrs.address === "string" && attrs.address.trim()) ||
      stripSolanaPrefix(resource.id);
    if (!poolAddress) continue;

    const rawName = typeof attrs.name === "string" ? attrs.name.trim() : "";
    const pairParts = rawName.split("/").map((s) => s.trim());
    const fallbackBaseSym = pairParts[0]?.split(/\s+/)[0] ?? "BASE";
    const fallbackQuoteSym = pairParts[1]?.split(/\s+/)[0] ?? "QUOTE";

    const baseToken = resolveTokenMetadata(
      resource.relationships?.base_token?.data,
      includedMap,
      fallbackBaseSym
    );
    const quoteToken = resolveTokenMetadata(
      resource.relationships?.quote_token?.data,
      includedMap,
      fallbackQuoteSym
    );

    const dexRef = resource.relationships?.dex?.data;
    const dexId = dexRef?.id ?? "unknown";
    const includedDex = dexRef?.id ? includedMap.get(`dex:${dexRef.id}`) : undefined;
    const dexName =
      (typeof includedDex?.attributes?.name === "string" &&
        includedDex.attributes.name.trim()) ||
      formatDexName(dexId);

    const poolCreatedAt =
      typeof attrs.pool_created_at === "string" && attrs.pool_created_at.trim()
        ? attrs.pool_created_at.trim()
        : null;

    const tx24 = attrs.transactions?.h24;

    pools.push({
      poolAddress,
      name: rawName || `${baseToken.symbol} / ${quoteToken.symbol}`,
      dexId,
      dexName,
      baseToken,
      quoteToken,
      basePriceUsd: parseNum(attrs.base_token_price_usd, 0),
      quotePriceUsd: parseNum(attrs.quote_token_price_usd, 0),
      reserveUsd: parseNum(attrs.reserve_in_usd, 0),
      fdvUsd: parseNullableNum(attrs.fdv_usd),
      marketCapUsd: parseNullableNum(attrs.market_cap_usd),
      volume24hUsd: parseNum(attrs.volume_usd?.h24, 0),
      volume1hUsd: parseNum(attrs.volume_usd?.h1, 0),
      priceChange24hPct: parseNum(attrs.price_change_percentage?.h24, 0),
      priceChange1hPct: parseNum(attrs.price_change_percentage?.h1, 0),
      buys24h: Math.max(0, Math.round(parseNum(tx24?.buys, 0))),
      sells24h: Math.max(0, Math.round(parseNum(tx24?.sells, 0))),
      buyers24h: Math.max(0, Math.round(parseNum(tx24?.buyers, 0))),
      sellers24h: Math.max(0, Math.round(parseNum(tx24?.sellers, 0))),
      poolCreatedAt,
      poolAgeDays: computePoolAgeDays(poolCreatedAt),
    });
  }

  return pools;
}

export async function getTrendingSolanaPools(
  duration: "5m" | "1h" | "6h" | "24h" = "1h",
  page = 1
): Promise<{ pools: PoolSnapshot[]; tier: CoinGeckoTier; cacheHit: boolean }> {
  const safePage = Math.max(1, Math.min(10, Math.floor(page)));
  const cacheKey = `trending-solana:${duration}:p${safePage}`;
  const cached = getCached<{ pools: PoolSnapshot[]; tier: CoinGeckoTier }>(cacheKey);
  if (cached) {
    return { ...cached, cacheHit: true };
  }

  const path = `/networks/solana/trending_pools?include=base_token,quote_token,dex&duration=${encodeURIComponent(
    duration
  )}&page=${safePage}`;
  const { data, tier } = await fetchOnchainJson<JsonApiPoolListResponse>(path);
  const pools = parsePoolSnapshots(data);

  setCached(cacheKey, { pools, tier }, TRENDING_TTL_MS);
  return { pools, tier, cacheHit: false };
}

export async function getTokenPools(
  mint: string,
  limit = 15
): Promise<{ pools: PoolSnapshot[]; tier: CoinGeckoTier; cacheHit: boolean }> {
  const cleanMint = mint.trim();
  if (!cleanMint) {
    return { pools: [], tier: getCoinGeckoTier(), cacheHit: false };
  }

  const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
  const cacheKey = `token-pools:${cleanMint}`;
  const cached = getCached<{ pools: PoolSnapshot[]; tier: CoinGeckoTier }>(cacheKey);
  if (cached) {
    return {
      pools: cached.pools.slice(0, safeLimit),
      tier: cached.tier,
      cacheHit: true,
    };
  }

  const path = `/networks/solana/tokens/${encodeURIComponent(
    cleanMint
  )}/pools?include=base_token,quote_token,dex&page=1`;
  const { data, tier } = await fetchOnchainJson<JsonApiPoolListResponse>(path);
  const pools = parsePoolSnapshots(data);

  setCached(cacheKey, { pools, tier }, TOKEN_POOLS_TTL_MS);
  return { pools: pools.slice(0, safeLimit), tier, cacheHit: false };
}

export async function getMultiTokenInfo(
  mints: string[]
): Promise<{ tokens: Record<string, MultiTokenInfo>; tier: CoinGeckoTier }> {
  const uniqueMints = Array.from(
    new Set(mints.map((m) => m.trim()).filter(Boolean))
  );

  const tokens: Record<string, MultiTokenInfo> = {};
  let activeTier: CoinGeckoTier = getCoinGeckoTier();

  if (uniqueMints.length === 0) {
    return { tokens, tier: activeTier };
  }

  const uncachedMints: string[] = [];
  for (const mint of uniqueMints) {
    const cached = getCached<{ info: MultiTokenInfo; tier: CoinGeckoTier }>(
      `multi-token:${mint}`
    );
    if (cached) {
      tokens[mint] = cached.info;
      activeTier = cached.tier;
    } else {
      uncachedMints.push(mint);
    }
  }

  for (let i = 0; i < uncachedMints.length; i += MULTI_TOKEN_BATCH_SIZE) {
    const batch = uncachedMints.slice(i, i + MULTI_TOKEN_BATCH_SIZE);
    const encodedBatch = batch.map((m) => encodeURIComponent(m)).join(",");
    const path = `/networks/solana/tokens/multi/${encodedBatch}?include=top_pools`;

    const { data, tier } = await fetchOnchainJson<JsonApiMultiTokenResponse>(path);
    activeTier = tier;

    const includedMap = buildIncludedMap(data.included);
    const resources = Array.isArray(data.data) ? data.data : [];

    for (const resource of resources) {
      const attrs = resource.attributes ?? {};
      const mint =
        (typeof attrs.address === "string" && attrs.address.trim()) ||
        stripSolanaPrefix(resource.id);
      if (!mint) continue;

      const firstPoolRef = resource.relationships?.top_pools?.data?.[0];
      let topPoolAddress: string | null = null;
      if (firstPoolRef?.id) {
        const includedPool = includedMap.get(`pool:${firstPoolRef.id}`);
        const addrFromIncluded = includedPool?.attributes?.address;
        topPoolAddress =
          (typeof addrFromIncluded === "string" && addrFromIncluded.trim()) ||
          stripSolanaPrefix(firstPoolRef.id) ||
          null;
      }

      const defaultDecimals = mint === SOL_MINT ? 9 : 6;
      const parsedDecimals = parseNum(attrs.decimals, defaultDecimals);
      const decimals =
        Number.isInteger(parsedDecimals) &&
        parsedDecimals >= 0 &&
        parsedDecimals <= 18
          ? parsedDecimals
          : defaultDecimals;

      const info: MultiTokenInfo = {
        mint,
        symbol:
          (typeof attrs.symbol === "string" && attrs.symbol.trim()) ||
          mint.slice(0, 6),
        name:
          (typeof attrs.name === "string" && attrs.name.trim()) ||
          (typeof attrs.symbol === "string" && attrs.symbol.trim()) ||
          mint.slice(0, 6),
        decimals,
        imageUrl: sanitizeImageUrl(attrs.image_url),
        priceUsd: parseNum(attrs.price_usd, 0),
        fdvUsd: parseNullableNum(attrs.fdv_usd),
        marketCapUsd: parseNullableNum(attrs.market_cap_usd),
        totalReserveUsd: parseNum(attrs.total_reserve_in_usd, 0),
        volume24hUsd: parseNum(attrs.volume_usd?.h24, 0),
        topPoolAddress,
      };

      tokens[mint] = info;
      setCached(`multi-token:${mint}`, { info, tier }, MULTI_TOKEN_TTL_MS);
    }
  }

  return { tokens, tier: activeTier };
}

export async function getPoolOhlcv(
  poolAddress: string,
  timeframe: "hour" | "day" | "minute" = "hour",
  aggregate = 1,
  limit = 168,
  tokenParam: string = "base"
): Promise<{ candles: OhlcvCandle[]; tier: CoinGeckoTier; cacheHit: boolean }> {
  const cleanAddress = poolAddress.trim();
  if (!cleanAddress) {
    return { candles: [], tier: getCoinGeckoTier(), cacheHit: false };
  }

  const safeAggregate = Math.max(1, Math.floor(aggregate));
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
  const safeTokenParam = tokenParam.trim() || "base";
  const cacheKey = `pool-ohlcv:${cleanAddress}:${timeframe}:${safeAggregate}:${safeLimit}:${safeTokenParam}`;
  const cached = getCached<{ candles: OhlcvCandle[]; tier: CoinGeckoTier }>(cacheKey);
  if (cached) {
    return { ...cached, cacheHit: true };
  }

  const path = `/networks/solana/pools/${encodeURIComponent(
    cleanAddress
  )}/ohlcv/${timeframe}?aggregate=${safeAggregate}&limit=${safeLimit}&currency=usd&token=${encodeURIComponent(
    safeTokenParam
  )}`;

  const { data, tier } = await fetchOnchainJson<JsonApiOhlcvResponse>(path, {
    forcePublicFallbackForDemo: true,
  });

  const rawList = data.data?.attributes?.ohlcv_list;
  const byTimestamp = new Map<number, OhlcvCandle>();

  if (Array.isArray(rawList)) {
    for (const row of rawList) {
      if (!Array.isArray(row) || row.length < 6) continue;
      const timestamp = parseNum(row[0], Number.NaN);
      const open = parseNum(row[1], Number.NaN);
      const high = parseNum(row[2], Number.NaN);
      const low = parseNum(row[3], Number.NaN);
      const close = parseNum(row[4], Number.NaN);
      const volume = parseNum(row[5], 0);

      if (
        !Number.isFinite(timestamp) ||
        timestamp <= 0 ||
        !Number.isFinite(open) ||
        !Number.isFinite(high) ||
        !Number.isFinite(low) ||
        !Number.isFinite(close) ||
        close <= 0
      ) {
        continue;
      }

      byTimestamp.set(timestamp, {
        timestamp,
        open,
        high,
        low,
        close,
        volume: Number.isFinite(volume) && volume >= 0 ? volume : 0,
      });
    }
  }

  const candles = Array.from(byTimestamp.values()).sort(
    (a, b) => a.timestamp - b.timestamp
  );

  if (candles.length > 0) {
    setCached(cacheKey, { candles, tier }, OHLCV_TTL_MS);
  }
  return { candles, tier, cacheHit: false };
}

export async function getSolBenchmarkOhlcv(
  limit = 168
): Promise<{
  candles: OhlcvCandle[];
  poolAddress: string | null;
  tier: CoinGeckoTier;
}> {
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(limit)));
  const cacheKey = `sol-benchmark-ohlcv:${safeLimit}`;
  const cached = getCached<{
    candles: OhlcvCandle[];
    poolAddress: string | null;
    tier: CoinGeckoTier;
  }>(cacheKey);
  if (cached) {
    return cached;
  }

  // Try canonical deep Orca Whirlpool SOL/USDC pool first to save a pool-lookup call
  try {
    const direct = await getPoolOhlcv(
      CANONICAL_SOL_USDC_POOL,
      "hour",
      1,
      safeLimit,
      "base"
    );
    if (direct.candles.length >= 10) {
      const result = {
        candles: direct.candles,
        poolAddress: CANONICAL_SOL_USDC_POOL,
        tier: direct.tier,
      };
      setCached(cacheKey, result, SOL_BENCHMARK_TTL_MS);
      return result;
    }
  } catch {
    // Fallback to dynamic pool discovery below
  }

  const { pools, tier: poolsTier } = await getTokenPools(SOL_MINT, 10);

  const solUsdcBasePools = pools
    .filter(
      (p) => p.baseToken.mint === SOL_MINT && p.quoteToken.mint === USDC_MINT
    )
    .sort((a, b) => b.reserveUsd - a.reserveUsd);

  const solBasePools = pools
    .filter((p) => p.baseToken.mint === SOL_MINT)
    .sort((a, b) => b.reserveUsd - a.reserveUsd);

  const selectedPool = solUsdcBasePools[0] ?? solBasePools[0] ?? pools[0] ?? null;

  if (!selectedPool) {
    return { candles: [], poolAddress: null, tier: poolsTier };
  }

  const { candles, tier: ohlcvTier } = await getPoolOhlcv(
    selectedPool.poolAddress,
    "hour",
    1,
    safeLimit,
    SOL_MINT
  );

  const result = {
    candles,
    poolAddress: selectedPool.poolAddress,
    tier: ohlcvTier,
  };

  if (candles.length > 0) {
    setCached(cacheKey, result, SOL_BENCHMARK_TTL_MS);
  }
  return result;
}
