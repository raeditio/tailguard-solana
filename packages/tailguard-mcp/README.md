# tailguard-mcp

Model Context Protocol (MCP) server for **TailGuard Solana** — real-time Solana DEX execution slippage, multi-pool liquidity depth, 168h Historical 95%/99% VaR & CVaR, SOL-crash portfolio stress testing, and x402 USDC pay-per-call risk audits.

- **Live App & Developer Portal:** https://tailguard-solana-drab.vercel.app/developers
- **x402 Catalog:** https://tailguard-solana-drab.vercel.app/api/v1/x402/catalog

## Quickstart

Run directly via `npx`:

```bash
npx -y tailguard-mcp
```

### Claude Desktop / Cursor MCP Config

Add to `claude_desktop_config.json` or `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "tailguard": {
      "command": "npx",
      "args": ["-y", "tailguard-mcp"],
      "env": {
        "TAILGUARD_API_KEY": "",
        "X402_PAYMENT_SIGNATURE": "",
        "TAILGUARD_API_BASE_URL": "https://tailguard-solana-drab.vercel.app"
      }
    }
  }
}
```

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `TAILGUARD_API_KEY` | Optional | Prepaid or subscription `tg_live_...` API key (skips HTTP 402). Claim at `/developers`. |
| `X402_PAYMENT_SIGNATURE` | Optional | Signed x402 payment header for pay-per-call USDC settlement on Solana or Base. |
| `TAILGUARD_API_BASE_URL` | Optional | Defaults to `https://tailguard-solana-drab.vercel.app`. |

## Available Tools

| Tool | Price | Description |
| --- | --- | --- |
| `tailguard_get_catalog` | Free | Returns x402 pricing, accepted USDC networks (Solana & Base), and Bazaar schemas. |
| `tailguard_scan_pools` | `$0.01 USDC` | Scores trending Solana DEX pools 0–100 on slippage, FDV/TVL fragility, and order flow. |
| `tailguard_audit_token` | `$0.02 USDC` | Multi-pool liquidity, 168h OHLCV Historical VaR/CVaR, SOL Beta, Kurtosis, and Jupiter quote check. |
| `tailguard_stress_portfolio` | `$0.03 USDC` | Wallet or basket Liquidity-Adjusted Net Exit Value, correlation matrix, and -15%/-30%/-50% SOL crash stress tests. |
