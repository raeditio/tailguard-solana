import { NextRequest, NextResponse } from "next/server";
import {
  HTTPFacilitatorClient,
  x402HTTPResourceServer,
  x402ResourceServer,
  type HTTPAdapter,
  type HTTPResponseInstructions,
  type RouteConfig,
  type RoutesConfig,
} from "@x402/core/server";
import type { PaymentOption } from "@x402/core/http";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import {
  bazaarResourceServerExtension,
  declareDiscoveryExtension,
} from "@x402/extensions/bazaar";
import { isValidSolanaAddress } from "./solana";
import { verifySubscriberApiKey } from "./subscriptions";

export const DEFAULT_X402_FACILITATOR_URL = "https://facilitator.payai.network";

export const BASE_MAINNET_CAIP2 = "eip155:8453" as const;
export const BASE_TESTNET_CAIP2 = "eip155:84532" as const;
export const SOLANA_MAINNET_CAIP2 =
  "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp" as const;
export const SOLANA_TESTNET_CAIP2 =
  "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1" as const;

export interface X402EnvConfig {
  facilitatorUrl: string;
  networkMode: "mainnet" | "testnet";
  evmNetwork: `${string}:${string}`;
  svmNetwork: `${string}:${string}`;
  payToEvm: string | null;
  payToSolana: string | null;
  configured: boolean;
}

export function isValidEvmAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address.trim());
}

export function getX402EnvConfig(): X402EnvConfig {
  const facilitatorUrl =
    process.env.X402_FACILITATOR_URL?.trim() || DEFAULT_X402_FACILITATOR_URL;
  const networkMode =
    process.env.X402_NETWORK_MODE?.trim().toLowerCase() === "testnet"
      ? "testnet"
      : "mainnet";

  const evmNetwork =
    networkMode === "testnet" ? BASE_TESTNET_CAIP2 : BASE_MAINNET_CAIP2;
  const svmNetwork =
    networkMode === "testnet" ? SOLANA_TESTNET_CAIP2 : SOLANA_MAINNET_CAIP2;

  const rawEvm = process.env.X402_PAY_TO_EVM?.trim() ?? "";
  const rawSvm = process.env.X402_PAY_TO_SOLANA?.trim() ?? "";

  const payToEvm = rawEvm && isValidEvmAddress(rawEvm) ? rawEvm : null;
  const payToSolana =
    rawSvm && isValidSolanaAddress(rawSvm) ? rawSvm : null;

  return {
    facilitatorUrl,
    networkMode,
    evmNetwork,
    svmNetwork,
    payToEvm,
    payToSolana,
    configured: Boolean(payToEvm || payToSolana),
  };
}

export function buildAccepts(priceUsd: string): PaymentOption[] {
  const cfg = getX402EnvConfig();
  const accepts: PaymentOption[] = [];

  if (cfg.payToSolana) {
    accepts.push({
      scheme: "exact",
      price: priceUsd,
      network: cfg.svmNetwork,
      payTo: cfg.payToSolana,
    });
  }
  if (cfg.payToEvm) {
    accepts.push({
      scheme: "exact",
      price: priceUsd,
      network: cfg.evmNetwork,
      payTo: cfg.payToEvm,
    });
  }

  return accepts;
}

export interface PaidEndpointSpec {
  id: "scanner" | "token" | "portfolio";
  method: "GET" | "POST";
  path: string;
  routePattern: string;
  priceUsd: string;
  description: string;
  discovery: Record<string, unknown>;
}

export function getPaidEndpointSpecs(): PaidEndpointSpec[] {
  return [
    {
      id: "scanner",
      method: "GET",
      path: "/api/v1/x402/scanner",
      routePattern: "GET /api/v1/x402/scanner",
      priceUsd: "$0.01",
      description:
        "TailGuard Solana Long-Tail Risk Scanner: scores trending Solana DEX pools 0-100 across multi-pool exit slippage, FDV/TVL, 24h order flow, and pool age. Data by CoinGecko API.",
      discovery: declareDiscoveryExtension({
        input: {
          duration: "24h",
          tradeSizeUsd: "10000",
          maxSlippagePct: "2",
        },
        inputSchema: {
          properties: {
            duration: {
              type: "string",
              enum: ["5m", "1h", "6h", "24h"],
              description: "Trending window",
            },
            tradeSizeUsd: {
              type: "string",
              description: "Target exit ticket in USD (100 - 5000000)",
            },
            maxSlippagePct: {
              type: "string",
              description: "Max slippage guardrail in % (0.3 - 25)",
            },
          },
        },
        output: {
          example: {
            dataSourceTier: "coingecko-pro",
            tradeSizeUsd: 10000,
            maxSlippagePct: 2,
            itemsCount: 20,
          },
        },
      }),
    },
    {
      id: "token",
      method: "GET",
      path: "/api/v1/x402/token/[mint]",
      routePattern: "GET /api/v1/x402/token/*",
      priceUsd: "$0.02",
      description:
        "TailGuard Solana Token Execution & Tail Risk Audit: aggregates multi-pool DEX depth, 168h OHLCV Historical 95%/99% VaR & CVaR, SOL Beta, Excess Kurtosis, $1K-$250K slippage curve, and live Jupiter quote check. Data by CoinGecko API.",
      discovery: declareDiscoveryExtension({
        input: {
          tradeSizeUsd: "10000",
          maxSlippagePct: "2",
        },
        inputSchema: {
          properties: {
            tradeSizeUsd: {
              type: "string",
              description: "Target exit ticket in USD",
            },
            maxSlippagePct: {
              type: "string",
              description: "Max slippage guardrail in %",
            },
          },
        },
        output: {
          example: {
            spotPriceUsd: 0.18,
            assessment: { overallScore: 33, grade: "B", verdict: "PASS" },
          },
        },
      }),
    },
    {
      id: "portfolio",
      method: "POST",
      path: "/api/v1/x402/portfolio",
      routePattern: "POST /api/v1/x402/portfolio",
      priceUsd: "$0.03",
      description:
        "TailGuard Solana Wallet Stress Lab: scans live Solana wallet (SOL + SPL + Token-2022) or custom basket for Liquidity-Adjusted Net Exit Value, Pairwise Correlation Matrix, Euler Risk Contributions, Portfolio VaR/CVaR, and -15%/-30%/-50% SOL crash stress tests. Data by CoinGecko API.",
      discovery: declareDiscoveryExtension({
        bodyType: "json",
        input: {
          walletAddress: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY",
          maxSlippagePct: 2,
        },
        inputSchema: {
          properties: {
            walletAddress: {
              type: "string",
              description: "Solana mainnet wallet address to scan",
            },
            customHoldings: {
              type: "array",
              description: "Optional array of { mint, uiAmount }",
            },
            maxSlippagePct: {
              type: "number",
              description: "Max slippage guardrail in %",
            },
          },
        },
        output: {
          example: {
            totalGrossValueUsd: 7742,
            totalNetLiquidationValueUsd: 7712,
            overallVerdict: "PASS",
          },
        },
      }),
    },
  ];
}

export function getX402Catalog(origin: string) {
  const cfg = getX402EnvConfig();
  const specs = getPaidEndpointSpecs();

  return {
    protocol: "x402",
    version: 2,
    app: "TailGuard Solana",
    configured: cfg.configured,
    networkMode: cfg.networkMode,
    facilitatorUrl: cfg.facilitatorUrl,
    acceptedNetworks: [
      ...(cfg.payToSolana
        ? [
            {
              network: cfg.svmNetwork,
              asset: "USDC (SPL)",
              payTo: cfg.payToSolana,
            },
          ]
        : []),
      ...(cfg.payToEvm
        ? [
            {
              network: cfg.evmNetwork,
              asset: "USDC (Base)",
              payTo: cfg.payToEvm,
            },
          ]
        : []),
    ],
    subscription: {
      header: "x-tailguard-api-key",
      priceUsdMonthly: "$19.00",
      helioPayLinkConfigured: Boolean(
        process.env.NEXT_PUBLIC_HELIO_PAY_LINK?.trim()
      ),
    },
    endpoints: specs.map((spec) => ({
      id: spec.id,
      method: spec.method,
      url: `${origin.replace(/\/$/, "")}${spec.path}`,
      priceUsd: spec.priceUsd,
      description: spec.description,
      bazaarExtension: spec.discovery,
    })),
    attribution: {
      text: "Data by CoinGecko API",
      url: "https://www.coingecko.com/en/api",
    },
  };
}

class NextRequestHttpAdapter implements HTTPAdapter {
  private readonly req: NextRequest;
  private readonly parsedUrl: URL;
  private readonly rawBody: string | undefined;

  constructor(req: NextRequest, rawBody?: string) {
    this.req = req;
    this.parsedUrl = new URL(req.url);
    this.rawBody = rawBody;
  }

  getHeader(name: string): string | undefined {
    return this.req.headers.get(name) ?? undefined;
  }

  getMethod(): string {
    return this.req.method.toUpperCase();
  }

  getPath(): string {
    return this.parsedUrl.pathname;
  }

  getUrl(): string {
    return this.req.url;
  }

  getAcceptHeader(): string {
    return this.req.headers.get("accept") ?? "*/*";
  }

  getUserAgent(): string {
    return this.req.headers.get("user-agent") ?? "";
  }

  getQueryParams(): Record<string, string | string[]> {
    const out: Record<string, string | string[]> = {};
    this.parsedUrl.searchParams.forEach((value, key) => {
      const existing = out[key];
      if (existing === undefined) {
        out[key] = value;
      } else if (Array.isArray(existing)) {
        existing.push(value);
      } else {
        out[key] = [existing, value];
      }
    });
    return out;
  }

  getQueryParam(name: string): string | string[] | undefined {
    const values = this.parsedUrl.searchParams.getAll(name);
    if (values.length === 0) return undefined;
    return values.length === 1 ? values[0] : values;
  }

  getBody(): unknown {
    if (!this.rawBody) return undefined;
    try {
      return JSON.parse(this.rawBody);
    } catch {
      return this.rawBody;
    }
  }
}

let cachedServerKey = "";
let cachedHttpServer: x402HTTPResourceServer | null = null;
let cachedInitPromise: Promise<void> | null = null;

function getOrCreateHttpServer(): x402HTTPResourceServer {
  const cfg = getX402EnvConfig();
  const cacheKey = `${cfg.facilitatorUrl}|${cfg.networkMode}|${cfg.payToEvm ?? ""}|${cfg.payToSolana ?? ""}`;

  if (cachedHttpServer && cachedServerKey === cacheKey) {
    return cachedHttpServer;
  }

  const facilitator = new HTTPFacilitatorClient({ url: cfg.facilitatorUrl });
  const resourceServer = new x402ResourceServer(facilitator)
    .register(cfg.evmNetwork, new ExactEvmScheme())
    .register(cfg.svmNetwork, new ExactSvmScheme())
    .registerExtension(bazaarResourceServerExtension);

  const routes: RoutesConfig = {};
  for (const spec of getPaidEndpointSpecs()) {
    const routeConfig: RouteConfig = {
      accepts: buildAccepts(spec.priceUsd),
      description: spec.description,
      mimeType: "application/json",
      extensions: spec.discovery as RouteConfig["extensions"],
    };
    routes[spec.routePattern] = routeConfig;
  }

  cachedServerKey = cacheKey;
  cachedHttpServer = new x402HTTPResourceServer(resourceServer, routes);
  cachedInitPromise = null;
  return cachedHttpServer;
}

async function ensureInitialized(
  httpServer: x402HTTPResourceServer
): Promise<void> {
  if (!cachedInitPromise) {
    cachedInitPromise = httpServer.initialize().catch((err) => {
      cachedInitPromise = null;
      throw err;
    });
  }
  await cachedInitPromise;
}

function buildInstructionResponse(
  instructions: HTTPResponseInstructions
): NextResponse {
  const body =
    instructions.body === undefined
      ? null
      : typeof instructions.body === "string"
        ? instructions.body
        : JSON.stringify(instructions.body);

  return new NextResponse(body, {
    status: instructions.status,
    headers: instructions.headers,
  });
}

export async function wrapPaidRoute<TContext = unknown>(
  req: NextRequest,
  ctx: TContext,
  endpointId: "scanner" | "token" | "portfolio",
  handler: (req: NextRequest, ctx: TContext) => Promise<Response>
): Promise<Response> {
  // 1. Check USDC subscription API key first
  const apiKey = req.headers.get("x-tailguard-api-key");
  if (apiKey) {
    const verification = verifySubscriberApiKey(apiKey);
    if (verification.valid) {
      const response = await handler(req, ctx);
      const headers = new Headers(response.headers);
      headers.set("X-TailGuard-Billing", "subscription");
      return new NextResponse(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
    return NextResponse.json(
      {
        error: verification.reason || "Invalid subscription API key.",
        setupUrl: "/developers",
      },
      { status: 401 }
    );
  }

  // 2. Fail closed if no payout address is configured
  const cfg = getX402EnvConfig();
  if (!cfg.configured) {
    return NextResponse.json(
      {
        error:
          "x402 payout address not configured on this deployment. Set X402_PAY_TO_SOLANA and/or X402_PAY_TO_EVM.",
        setupUrl: "/developers",
      },
      { status: 503 }
    );
  }

  // 3. Buffer body once for POST routes so both x402 adapter and handler can read it
  let forwardReq = req;
  let rawBody: string | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    rawBody = await req.text();
    forwardReq = new NextRequest(req.url, {
      method: req.method,
      headers: req.headers,
      body: rawBody,
    });
  }

  const spec = getPaidEndpointSpecs().find((s) => s.id === endpointId);
  const httpServer = getOrCreateHttpServer();

  try {
    await ensureInitialized(httpServer);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Facilitator initialization failed";
    return NextResponse.json(
      {
        error: `x402 facilitator unavailable: ${msg}`,
        facilitatorUrl: cfg.facilitatorUrl,
      },
      { status: 502 }
    );
  }

  const adapter = new NextRequestHttpAdapter(req, rawBody);
  const processResult = await httpServer.processHTTPRequest({
    adapter,
    path: adapter.getPath(),
    method: adapter.getMethod(),
    paymentHeader:
      req.headers.get("payment-signature") ??
      req.headers.get("x-payment") ??
      undefined,
    routePattern: spec?.routePattern,
  });

  if (processResult.type === "payment-error") {
    return buildInstructionResponse(processResult.response);
  }

  // Execute underlying TailGuard route handler
  const handlerResponse = await handler(forwardReq, ctx);

  if (processResult.type === "no-payment-required") {
    return handlerResponse;
  }

  // Do not settle payment if the underlying handler returned an error
  if (handlerResponse.status >= 400) {
    return handlerResponse;
  }

  const responseBuffer = Buffer.from(await handlerResponse.arrayBuffer());
  const responseHeadersRecord: Record<string, string> = {};
  handlerResponse.headers.forEach((v, k) => {
    responseHeadersRecord[k] = v;
  });

  const settleResult = await httpServer.processSettlement(
    processResult.paymentPayload,
    processResult.paymentRequirements,
    processResult.declaredExtensions,
    {
      request: {
        adapter,
        path: adapter.getPath(),
        method: adapter.getMethod(),
      },
      responseBody: responseBuffer,
      responseHeaders: responseHeadersRecord,
    }
  );

  if (!settleResult.success) {
    return buildInstructionResponse(settleResult.response);
  }

  const finalHeaders = new Headers(handlerResponse.headers);
  for (const [k, v] of Object.entries(settleResult.headers)) {
    finalHeaders.set(k, v);
  }
  finalHeaders.set("X-TailGuard-Billing", "x402");

  return new NextResponse(responseBuffer, {
    status: handlerResponse.status,
    statusText: handlerResponse.statusText,
    headers: finalHeaders,
  });
}
