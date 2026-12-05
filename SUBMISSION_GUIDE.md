# TailGuard — Superteam Earn Submission & ROI Playbook

## 1. Target Listing & Deadlines
- **Hackathon:** Long Tail: A CoinGecko API Hackathon on Solana (`https://superteam.fun/earn/hackathon/long-tail`)
- **Selected Track:** **Trading & Financial Markets with CoinGecko Data**
  - Direct Listing URL: `https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data`
  - **Cash Prizes:** 1st **$3,000 USDC** · 2nd **$2,000 USDC** · 3rd **$1,250 USDC** (plus 1-year CoinGecko API Lite/Analyst plans for top 5)
- **Complimentary Analyst API Key Form Deadline:** **Dec 12, 2026, 23:59 UTC** (claim your free 500 RPM Analyst key from the hackathon page and put it in Vercel env var `COINGECKO_PRO_API_KEY` so judges experience instant sub-second loads with zero 429s!)
- **Submission Deadline:** **Dec 15, 2026, 23:59 UTC**
- **Winners Announced:** **Dec 22, 2026**

---

## 2. 10-Minute Launch & Submission Checklist

1. **Claim Complimentary CoinGecko Analyst Key** (from the Superteam Earn hackathon page before Dec 12).
2. **Push to a Public GitHub Repository** (confirm `.env.local` is NOT tracked — already in `.gitignore`):
   ```bash
   cd C:\Users\conan\.gemini\antigravity\scratch\tailguard-solana
   git remote add origin https://github.com/<YOUR_USERNAME>/tailguard-solana.git
   git push -u origin main
   ```
3. **Deploy to Vercel (Free Tier, ~2 minutes):**
   - Import the GitHub repo in [vercel.com/new](https://vercel.com/new).
   - Add **Server-Side Environment Variables** in Vercel Project Settings:
     - `COINGECKO_PRO_API_KEY` = *(your complimentary hackathon Analyst key)*
     - `SOLANA_RPC_URL` = *(optional: free Helius / QuickNode Solana mainnet RPC for instant wallet scans)*
     - `NEXT_PUBLIC_APP_URL` = `https://<your-deployment>.vercel.app`
   - Deploy and verify `https://<your-deployment>.vercel.app/api/health` shows `"dataSourceTier": "coingecko-pro"`.
4. **Capture 3–4 Crisp Screenshots** of your deployed Vercel app and commit them into `docs/screenshots/`:
   - `docs/screenshots/scanner.png` (Long-Tail Risk Scanner tab with live Solana pools)
   - `docs/screenshots/token-audit.png` (Token Execution Audit tab for JUP or BONK showing OHLCV chart, Slippage Curve, Jupiter Comparison & Math Audit)
   - `docs/screenshots/portfolio-stress.png` (Wallet Stress Lab showing 4×4 Correlation Heatmap, VaR/CVaR & SOL Crash Stress Test)
   - `docs/screenshots/blink-preview.png` (Live Solana Blink Preview card)
5. **Record a Tight 2m45s Demo Video** (Loom / YouTube unlisted — use the script below).
6. **Submit on Superteam Earn** (`https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data`) with your Solana wallet address, live Vercel URL, public GitHub URL, and demo video link.

---

## 3. Word-for-Word 2m45s Demo Video Script (Optimized for the Judging Rubric)

- **[0:00–0:20] The Problem & Hook**
  > "On Solana's long tail, traders don't just lose money on direction—they get wrecked by phantom DEX liquidity, hidden correlation to SOL, and fat-tail crashes. This is **TailGuard**, a quantitative liquidity, VaR/CVaR, and execution risk terminal built for Solana with the CoinGecko Onchain API."

- **[0:20–0:55] Tab 1 — Long-Tail Risk Scanner (CoinGecko Onchain Trending Pools)**
  > "Every trending Solana pool here is pulled live from CoinGecko's Onchain API. Watch what happens when I switch my ticket size from $1,000 to $25,000 with a 2% slippage guardrail: TailGuard immediately recalculates multi-pool exit slippage, FDV-to-Liquidity fragility, 24-hour buy/sell order flow, and flags thin pools as **BLOCK** before you ever touch them."

- **[0:55–1:40] Tab 2 — Token Execution Audit & 'Are the Numbers Right?'**
  > "Let's click into **JUP**—or paste any SPL mint. TailGuard aggregates all 10 CoinGecko-indexed Solana DEX pools, pulls 168 hourly OHLCV candles, and computes exact Historical 95% and 99% VaR and CVaR, Max Drawdown, Excess Kurtosis, and Beta to SOL.
  > Here's our **$1K to $250K exit slippage curve** with the exact Max Safe Position Size—and right next to it, a live **CoinGecko Spot vs. Jupiter Swap Route** check verifying real on-chain executable impact.
  > Click **Verify the Math** to inspect every formula, pool address, and candle count—backed by 15 automated Vitest unit tests."

- **[1:40–2:20] Tab 3 — Solana Wallet Stress Lab**
  > "Next, in **Wallet Stress Lab**, connect Phantom/Solflare or paste any Solana mainnet wallet to scan real SPL and Token-2022 balances on-chain—or load a multi-token long-tail desk.
  > TailGuard computes Gross Value versus **Liquidity-Adjusted Net Exit Value**, our exact **Pairwise Correlation Matrix**, **Component Risk Contributions**, **Historical Portfolio VaR/CVaR**, and **SOL Crash Stress Scenarios** down to a -50% tail event with panic liquidity haircuts."

- **[2:20–2:45] Risk-Gated Solana Blink & Closing**
  > "Finally, TailGuard exposes a live **Solana Actions v2.4 Blink** at `/api/actions/guard`. Before building an unsigned Jupiter swap transaction, the server re-checks CoinGecko liquidity and live route impact—automatically blocking swaps that violate your slippage limit.
  > Zero leaked keys, open-source on GitHub, and live on Vercel. Thanks for watching!"

---

## 4. Copy-Paste Superteam Earn Submission Summary

> **Project Name:** TailGuard — Long-Tail Liquidity, VaR/CVaR & Execution Risk Terminal for Solana
>
> **Summary:** TailGuard is an institutional-grade quantitative risk terminal and risk-gated Solana Blink for long-tail SPL tokens, powered by the CoinGecko Onchain API. Built specifically around the Trading & Financial Markets lens (*"Are the numbers right, and is the risk handled?"*), TailGuard combines:
> - **Long-Tail Risk Scanner:** Scores live CoinGecko trending Solana DEX pools (`0–100`) on multi-pool exit slippage, FDV/TVL fragility, order-flow imbalance, and pool maturity with `PASS`/`CAUTION`/`BLOCK` trade guardrails.
> - **Token Execution & Tail Audit:** Aggregates multi-DEX pool depth, computes 7-day hourly Historical 95%/99% VaR & CVaR, Max Drawdown, Beta to SOL, and Excess Kurtosis, plots a `$1K–$250K` exit slippage curve with exact Max Safe Position Size, cross-checks CoinGecko spot against live Jupiter route impact, and exposes an auditable formula drawer backed by 15 Vitest unit tests.
> - **Solana Wallet Stress Lab:** Scans live Solana mainnet wallets (SOL + SPL + Token-2022 via RPC or connected wallet) to compute Liquidity-Adjusted Net Exit Value, exact Pairwise Correlation Matrix, Euler Risk Contributions, Portfolio VaR/CVaR, and `-15%/-30%/-50%` SOL Crash Stress Tests with panic liquidity crunch multipliers.
> - **Risk-Gated Solana Actions / Blinks (`/api/actions/guard`):** Enforces CoinGecko liquidity and Jupiter slippage limits server-side before returning an unsigned swap transaction.
