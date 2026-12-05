import type { WalletHoldingInput } from "./types";

const SOL_MINT = "So11111111111111111111111111111111111111112";

export interface FeaturedSolanaToken {
  mint: string;
  symbol: string;
  name: string;
  category: "Layer 1" | "DeFi" | "Infrastructure" | "Memecoin";
}

export const FEATURED_SOLANA_TOKENS: FeaturedSolanaToken[] = [
  {
    mint: SOL_MINT,
    symbol: "SOL",
    name: "Solana",
    category: "Layer 1",
  },
  {
    mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
    symbol: "JUP",
    name: "Jupiter",
    category: "DeFi",
  },
  {
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    symbol: "BONK",
    name: "Bonk",
    category: "Memecoin",
  },
  {
    mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
    symbol: "WIF",
    name: "dogwifhat",
    category: "Memecoin",
  },
  {
    mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
    symbol: "RAY",
    name: "Raydium",
    category: "DeFi",
  },
  {
    mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
    symbol: "PYTH",
    name: "Pyth Network",
    category: "Infrastructure",
  },
  {
    mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
    symbol: "JTO",
    name: "Jito",
    category: "DeFi",
  },
  {
    mint: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv",
    symbol: "PENGU",
    name: "Pudgy Penguins",
    category: "Memecoin",
  },
  {
    mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
    symbol: "POPCAT",
    name: "Popcat",
    category: "Memecoin",
  },
  {
    mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
    symbol: "FARTCOIN",
    name: "Fartcoin",
    category: "Memecoin",
  },
];

export interface DemoPortfolioPreset {
  id: string;
  name: string;
  description: string;
  riskProfile: "Balanced" | "High-Beta" | "Extreme Tail Risk";
  holdings: WalletHoldingInput[];
}

export const DEMO_PORTFOLIOS: DemoPortfolioPreset[] = [
  {
    id: "high-beta-memecoin-desk",
    name: "High-Beta Memecoin Desk",
    description:
      "Active Solana meme desk running correlated high-beta names alongside a SOL collateral sleeve.",
    riskProfile: "High-Beta",
    holdings: [
      {
        mint: SOL_MINT,
        symbol: "SOL",
        name: "Solana",
        uiAmount: 85,
        decimals: 9,
      },
      {
        mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm",
        symbol: "WIF",
        name: "dogwifhat",
        uiAmount: 18_500,
        decimals: 6,
      },
      {
        mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
        symbol: "BONK",
        name: "Bonk",
        uiAmount: 650_000_000,
        decimals: 5,
      },
      {
        mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
        symbol: "POPCAT",
        name: "Popcat",
        uiAmount: 32_000,
        decimals: 9,
      },
      {
        mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
        symbol: "FARTCOIN",
        name: "Fartcoin",
        uiAmount: 24_000,
        decimals: 6,
      },
      {
        mint: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv",
        symbol: "PENGU",
        name: "Pudgy Penguins",
        uiAmount: 420_000,
        decimals: 6,
      },
    ],
  },
  {
    id: "solana-defi-core-long-tail",
    name: "Solana DeFi Core + Long Tail",
    description:
      "Core Solana L1 and blue-chip DeFi protocols paired with a smaller tactical allocation to liquid memes.",
    riskProfile: "Balanced",
    holdings: [
      {
        mint: SOL_MINT,
        symbol: "SOL",
        name: "Solana",
        uiAmount: 180,
        decimals: 9,
      },
      {
        mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
        symbol: "JUP",
        name: "Jupiter",
        uiAmount: 18_000,
        decimals: 6,
      },
      {
        mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
        symbol: "RAY",
        name: "Raydium",
        uiAmount: 3_500,
        decimals: 6,
      },
      {
        mint: "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL",
        symbol: "JTO",
        name: "Jito",
        uiAmount: 3_200,
        decimals: 9,
      },
      {
        mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3",
        symbol: "PYTH",
        name: "Pyth Network",
        uiAmount: 28_000,
        decimals: 6,
      },
      {
        mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
        symbol: "BONK",
        name: "Bonk",
        uiAmount: 220_000_000,
        decimals: 5,
      },
    ],
  },
  {
    id: "concentrated-micro-cap-degenerate",
    name: "Concentrated Micro-Cap Degenerate",
    description:
      "Oversized positions in volatile pump.fun & long-tail memecoins with acute exit-slippage and crash-correlation risk.",
    riskProfile: "Extreme Tail Risk",
    holdings: [
      {
        mint: "9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump",
        symbol: "FARTCOIN",
        name: "Fartcoin",
        uiAmount: 140_000,
        decimals: 6,
      },
      {
        mint: "2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump",
        symbol: "PNUT",
        name: "Peanut the Squirrel",
        uiAmount: 165_000,
        decimals: 6,
      },
      {
        mint: "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5",
        symbol: "MEW",
        name: "cat in a dogs world",
        uiAmount: 4_800_000,
        decimals: 5,
      },
      {
        mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr",
        symbol: "POPCAT",
        name: "Popcat",
        uiAmount: 75_000,
        decimals: 9,
      },
      {
        mint: "2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv",
        symbol: "PENGU",
        name: "Pudgy Penguins",
        uiAmount: 950_000,
        decimals: 6,
      },
    ],
  },
];

export interface PublicWalletPreset {
  id: string;
  label: string;
  address: string;
  description: string;
  badge: string;
}

/**
 * Real public Solana mainnet addresses for live on-chain RPC scanning (read-only).
 */
export const PUBLIC_SOLANA_WALLETS: PublicWalletPreset[] = [
  {
    id: "toly-sol-public",
    label: "toly.sol (Public On-Chain Wallet)",
    address: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY",
    description:
      "Public SNS wallet (toly.sol) on Solana mainnet — holds live SOL and long-tail SPL tokens scanned directly via RPC.",
    badge: "Live Mainnet RPC",
  },
  {
    id: "solana-mainnet-whale",
    label: "Solana Ecosystem Whale (Public On-Chain Wallet)",
    address: "MJKqp326RZCHnAAbew9MDdui3iCKWco7fsK9sVuZTX2",
    description:
      "Well-known public Solana mainnet whale/ecosystem address — scan live balances and SPL positions directly via RPC.",
    badge: "Live Mainnet RPC",
  },
];
