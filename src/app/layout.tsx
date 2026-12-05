import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TailGuard | Solana Long-Tail Liquidity, VaR & Execution Risk Terminal",
  description:
    "Quantitative execution slippage, multi-pool liquidity depth, historical VaR/CVaR, SOL-crash stress testing, and risk-gated Solana Blinks powered by CoinGecko Onchain API.",
  icons: {
    icon: "/tailguard-icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#070b11] text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
