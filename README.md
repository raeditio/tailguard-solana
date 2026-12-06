# TailGuard — Long-Tail Liquidity, VaR/CVaR & Execution Risk Terminal for Solana

> **Live App:** [https://tailguard-solana-drab.vercel.app](https://tailguard-solana-drab.vercel.app) · **Solana Actions Blink:** [`/api/actions/guard`](https://tailguard-solana-drab.vercel.app/api/actions/guard?mint=JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN)
>
> **Long Tail: Trading & Financial Markets with CoinGecko Data (Superteam Earn Hackathon — Dec 1–15, 2026)**
>
> **Track Lens:** *"Are the numbers right, and is the risk handled?"*
>
> **Data by [CoinGecko API](https://www.coingecko.com/en/api)** · On-chain DEX pool & OHLCV data powered by CoinGecko Onchain API / GeckoTerminal.

---

## Why TailGuard?

Active Solana traders rarely blow up from spot price direction alone—on **long-tail Solana SPL tokens**, real losses come from **unmeasured execution and tail risks**:

1. **Phantom Liquidity & Exit Slippage:** A `$25,000` position in a trending Solana token with `$120,000` DEX TVL suffers massive exit slippage when liquidated under stress.
2. **Hidden Portfolio Beta & Correlation:** Holding 6 "different" Solana long-tail tokens that all carry `0.85+` correlation to SOL is disguised leverage, not diversification.
3. **Fat-Tail Drawdowns (Kurtosis & CVaR):** Standard volatility understates Solana tail crashes; **Historical 95%/99% VaR & CVaR (Expected Shortfall)** and **SOL Crash Stress Scenarios** quantify what actually happens in the worst 5% and 1% of hours.
4. **Unguarded Trade Execution:** Traders sign swaps without an automated pre-trade liquidity/slippage risk gate.

**TailGuard** solves all four in one deterministic, auditable Solana trading risk terminal:
- **Long-Tail Risk Scanner:** Live Solana trending pools scored `0–100` across 5 transparent risk factors with configurable ticket sizes (`$1K–$100K`) and slippage guardrails (`PASS` / `CAUTION` / `BLOCK`).
- **Token Execution & Tail Risk Audit:** Multi-pool liquidity aggregation, 7-day hourly OHLCV drawdown & VaR/CVaR/Beta/Kurtosis analytics, **$1K–$250K Exit Slippage Curve** with **Max Safe Position Size**, **CoinGecko Spot vs. Live Jupiter Executable Route** comparison, and an expandable **"Verify the Math"** formula audit drawer.
- **Solana Wallet Stress Lab:** Connect Phantom/Solflare/Backpack or paste **any Solana mainnet wallet address** to scan live SOL + SPL + Token-2022 balances, compute **Liquidity-Adjusted Net Exit Value**, exact **Pairwise Correlation Matrix Heatmap**, **Euler Component Risk Contributions**, **Historical Portfolio VaR/CVaR**, and **SOL Crash Stress Tests (`-15%` / `-30%` / `-50%` with panic liquidity haircuts)**.
- **Risk-Gated Solana Actions / Blinks (`/api/actions/guard`):** Live Solana Actions v2.4 endpoint that checks CoinGecko pool depth and Jupiter live route impact *server-side* before building an unsigned swap transaction—blocking trades that breach your slippage guard.

---

## Screenshots

| Long-Tail Risk Scanner | Token Execution & Tail Audit |
|---|---|
| ![TailGuard Long-Tail Risk Scanner](docs/screenshots/scanner.png) | ![TailGuard Token Execution Audit](docs/screenshots/token-audit.png) |

| Solana Wallet Stress Lab (Correlation & VaR) | Risk-Gated Solana Blink & Jupiter Check |
|---|---|
| ![TailGuard Wallet Stress Lab](docs/screenshots/portfolio-stress.png) | ![TailGuard Risk-Gated Solana Blink](docs/screenshots/blink-preview.png) |

---

## How CoinGecko API is Used

All CoinGecko API requests run **strictly server-side** inside Next.js Route Handlers (`src/lib/coingecko.ts`)—**no API keys are ever exposed to the browser or committed to the repository**.

TailGuard automatically selects the highest-tier CoinGecko Onchain endpoint configured in `.env.local`:
- **CoinGecko Pro / Analyst / Lite (`COINGECKO_PRO_API_KEY`):** `https://pro-api.coingecko.com/api/v3/onchain` via `x-cg-pro-api-key` (500 RPM, full OHLCV + 50-mint batching).
- **CoinGecko Demo (`COINGECKO_DEMO_API_KEY`):** `https://api.coingecko.com/api/v3/onchain` via `x-cg-demo-api-key` (with automatic GeckoTerminal fallback for OHLCV).
- **Keyless Public Fallback:** `https://api.geckoterminal.com/api/v2` with server-side request pacing, TTL caching, and HTTP `429` exponential backoff—allowing judges to run the full application immediately with **zero configuration**.

### CoinGecko Endpoints Driving TailGuard
| Endpoint | Purpose in TailGuard |
|---|---|
| `GET /networks/solana/trending_pools?include=base_token,quote_token,dex` | Powers the **Long-Tail Risk Scanner** with live reserve USD, 24h volume, 24h buy/sell tx counts, FDV, pool age, and DEX venue breakdown. |
| `GET /networks/solana/tokens/{mint}/pools?include=base_token,quote_token,dex` | Aggregates **multi-pool Solana DEX liquidity** (Raydium, Orca, Meteora, PumpSwap) to compute optimal split exit slippage, pool concentration (`1/HHI`), and max safe ticket size. |
| `GET /networks/solana/tokens/multi/{mints}?include=top_pools` | Batch-hydrates live USD spot prices, total reserves, 24h volume, and primary pool addresses for up to 30 SPL holdings in a Solana wallet. |
| `GET /networks/solana/pools/{pool}/ohlcv/hour?aggregate=1&limit=168&currency=usd` | Supplies 7-day hourly OHLCV candles for both target tokens and the SOL/USDC benchmark to compute **log-return covariance, correlation matrices, Historical 95%/99% VaR & CVaR, Max Drawdown, Beta to SOL, Skewness, and Excess Kurtosis**. |

---

## How Solana is Used

1. **Live Solana Mainnet RPC Portfolio Scanning (`src/lib/solana.ts`):**
   - Queries `getBalance` (native SOL) and `getParsedTokenAccountsByOwner` for **both the SPL Token Program (`Tokenkeg...`) and Token-2022 (`TokenzQd...`)**, filtering dust/NFTs and aggregating holdings across accounts for any pasted or connected Solana wallet.
2. **Solana Wallet Connection (`src/components/WalletButton.tsx`):**
   - Detects and connects injected Solana wallets (Phantom, Solflare, Backpack) so traders can audit their own mainnet portfolio in one click.
3. **Live Jupiter Swap Route Verification (`src/lib/jupiter.ts`):**
   - Calls `GET https://api.jup.ag/swap/v1/quote` to compare CoinGecko DEX spot mid-price against actual executable Solana multi-hop route impact and AMM venues.
4. **Solana Actions / Blinks Risk-Gated Execution (`src/app/actions.json/route.ts` & `src/app/api/actions/guard/route.ts`):**
   - Implements the **Solana Actions v2.4** specification (`X-Action-Version: 2.4`, `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`, full CORS headers).
   - `GET /api/actions/guard?mint=<MINT>` returns a live Blink card displaying TailGuard's Risk Score, DEX Liquidity, Max Safe Ticket, and Risk Verdict (disabling action buttons when `BLOCK`ed).
   - `POST /api/actions/guard` re-verifies both CoinGecko liquidity and live Jupiter route impact before calling `POST https://api.jup.ag/swap/v1/swap` to return a signable base64 transaction—refusing execution if the slippage guardrail is breached.

---

## Quantitative Methodology & Verification

Every calculation lives in a pure, deterministic TypeScript module (`src/lib/risk-engine.ts`) covered by **15 automated Vitest unit tests** (`tests/risk-engine.test.ts`):

- **Multi-Pool Constant-Product Exit Slippage:**
  $$\text{slippage}(Q) = \min\!\left(99.9\%,\;\left(\frac{Q}{0.5 \cdot \sum_k \text{TVL}_k + Q} + 0.0025\right)\cdot 100\%\right)$$
- **Exact Liquidity-Capped Max Safe Position Size:**
  $$Q_{\max} = \left(0.5 \cdot \sum_k \text{TVL}_k\right) \cdot \frac{p}{1 - p}, \quad p = \max\!\left(0,\;\frac{\text{maxSlippagePct}}{100} - 0.0025\right)$$
- **Historical VaR & CVaR (Expected Shortfall):** Computed empirically from aligned hourly log returns $r_t = \ln(C_t / C_{t-1})$ with strict mathematical guarantee $\text{CVaR}_\alpha \ge \text{VaR}_\alpha \ge 0$ (no Gaussian normality assumption).
- **Portfolio Risk & Euler Decomposition:** Exact sample covariance $\Sigma$, portfolio volatility $\sqrt{w^\top \Sigma w}$, diversification ratio $\frac{\sum w_i \sigma_i}{\sqrt{w^\top \Sigma w}}$, and component risk contributions summing to `100%`.
- **SOL Crash Stress Scenarios:** Propagates `-15%`, `-30%`, and `-50%` SOL shocks via empirical asset betas plus `1.0x / 1.5x / 2.25x` panic liquidity crunch multipliers on exit slippage.

---

## Setup & Local Run Instructions

### Prerequisites
- **Node.js `>= 20.0.0`** (verified on Node `v22.14.0`) and `npm`

### 1. Install dependencies
```bash
git clone <YOUR_PUBLIC_REPO_URL>
cd tailguard-solana
npm install
```

### 2. Configure environment variables (optional)
```bash
cp .env.example .env.local
```
- **Zero-config start:** Leave `.env.local` empty to run immediately on CoinGecko's public GeckoTerminal Onchain API.
- **Recommended (Hackathon Analyst / Pro Key):** Set `COINGECKO_PRO_API_KEY=<your_key>` in `.env.local` for 500 RPM speed and zero public rate-limit waits.
- **Optional RPC / Jupiter:** Set `SOLANA_RPC_URL` (e.g., Helius/QuickNode) and `JUPITER_API_KEY` for higher throughput.

### 3. Run unit tests, typecheck & development server
```bash
npm run typecheck
npm test
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 4. Production build & 7-point live end-to-end verification
```bash
npm run build
node scripts/smoke-test.mjs
```

---

## x402 Pay-Per-Call API & MCP Server (Agent Monetization)

In addition to the free interactive web terminal, TailGuard exposes pay-per-call **x402 v2** endpoints with **Bazaar discovery schemas** (accepting USDC on **Solana** & **Base**) plus a standalone **MCP server** (`mcp/tailguard-mcp-server.mjs`):

| Endpoint | Price (USDC) | Purpose |
|---|---|---|
| `GET /api/v1/x402/catalog` | Free | Live x402 status, accepted networks, pricing & Bazaar schemas |
| `GET /api/v1/x402/scanner` | `$0.01` | Trending Solana DEX pool risk scanner |
| `GET /api/v1/x402/token/[mint]` | `$0.02` | Multi-pool liquidity, 168h VaR/CVaR, slippage curve & Jupiter check |
| `POST /api/v1/x402/portfolio` | `$0.03` | Live wallet scan, correlation matrix, Euler risk & SOL crash stress tests |

- Developer Portal: `/developers`
- Optional `$19/mo` USDC subscription webhook: `POST /api/v1/billing/helio-webhook` (mints stateless HMAC `tg_live_...` keys accepted via `x-tailguard-api-key`).

---

## Built for Long Tail Hackathon (Dec 1–15, 2026)

100% new codebase written from scratch during the Dec 1–15, 2026 hackathon build window.

## Attribution & Disclaimer

- Market & on-chain DEX data provided by **[CoinGecko API](https://www.coingecko.com/en/api)** / GeckoTerminal.
- TailGuard is an analytical and risk-management tool for informational purposes only and does not constitute financial advice.
