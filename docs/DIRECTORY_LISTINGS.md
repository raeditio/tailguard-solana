# TailGuard Directory & Ecosystem Listings

Ready-to-submit entries for MCP registries and x402 agent directories.

## 1. Smithery (`https://smithery.ai`)
- **Repository:** `https://github.com/raeditio/tailguard-solana`
- **Package / Config Path:** `packages/tailguard-mcp` (includes `smithery.yaml`)
- **Name:** `TailGuard Solana Risk`
- **Short Description:** Quantitative Solana DEX execution slippage, multi-pool liquidity depth, 168h Historical VaR/CVaR, and portfolio crash stress-testing via MCP and x402 USDC.
- **Category:** Finance / Crypto / Risk Analytics

## 2. Glama (`https://glama.ai/mcp/servers`)
- **GitHub URL:** `https://github.com/raeditio/tailguard-solana/tree/main/packages/tailguard-mcp`
- **Install Command:** `npx -y tailguard-mcp`
- **Tools Exposed:** `tailguard_get_catalog`, `tailguard_scan_pools`, `tailguard_audit_token`, `tailguard_stress_portfolio`

## 3. MCP.so (`https://mcp.so`)
- **Title:** `TailGuard Solana`
- **Command:** `npx -y tailguard-mcp`
- **Homepage:** `https://tailguard-solana-drab.vercel.app/developers`
- **Tags:** `solana`, `defi`, `var`, `slippage`, `x402`, `usdc`, `jupiter`

## 4. `awesome-mcp-servers` (GitHub PR Entry)
```markdown
- **[TailGuard Solana](https://github.com/raeditio/tailguard-solana/tree/main/packages/tailguard-mcp)** - Solana long-tail DEX liquidity, execution slippage curves, 168h Historical VaR/CVaR, and SOL-crash portfolio stress testing via x402 USDC or prepaid API keys (`npx -y tailguard-mcp`).
```

## 5. x402 Bazaar / Facilitator Discovery
- **Catalog URL:** `https://tailguard-solana-drab.vercel.app/api/v1/x402/catalog`
- **Paid Endpoints:**
  - `GET https://tailguard-solana-drab.vercel.app/api/v1/x402/scanner` (`$0.01 USDC`)
  - `GET https://tailguard-solana-drab.vercel.app/api/v1/x402/token/[mint]` (`$0.02 USDC`)
  - `POST https://tailguard-solana-drab.vercel.app/api/v1/x402/portfolio` (`$0.03 USDC`)
- **Accepted Networks:** Solana Mainnet (`solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`) & Base Mainnet (`eip155:8453`)
