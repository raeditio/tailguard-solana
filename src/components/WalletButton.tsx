"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  LogOut,
  ScanSearch,
  Wallet,
  X,
} from "lucide-react";
import { shortAddress } from "@/lib/format";

interface SolanaPublicKeyLike {
  toString(): string;
  toBase58?: () => string;
}

interface SolanaWalletProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  publicKey?: SolanaPublicKeyLike | null;
  isConnected?: boolean;
  connect: (opts?: {
    onlyIfTrusted?: boolean;
  }) => Promise<{ publicKey?: SolanaPublicKeyLike } | void>;
  disconnect?: () => Promise<void>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  off?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (
    event: string,
    listener: (...args: unknown[]) => void
  ) => void;
}

interface SolanaWindow extends Window {
  phantom?: { solana?: SolanaWalletProvider };
  solflare?: SolanaWalletProvider;
  backpack?: { solana?: SolanaWalletProvider };
  solana?: SolanaWalletProvider;
}

interface DetectedProvider {
  name: string;
  provider: SolanaWalletProvider;
}

function detectSolanaProvider(): DetectedProvider | null {
  if (typeof window === "undefined") return null;
  const w = window as SolanaWindow;

  if (w.phantom?.solana) {
    return { name: "Phantom", provider: w.phantom.solana };
  }
  if (w.solflare) {
    return { name: "Solflare", provider: w.solflare };
  }
  if (w.backpack?.solana) {
    return { name: "Backpack", provider: w.backpack.solana };
  }
  if (w.solana) {
    const label = w.solana.isPhantom
      ? "Phantom"
      : w.solana.isSolflare
        ? "Solflare"
        : w.solana.isBackpack
          ? "Backpack"
          : "Solana Wallet";
    return { name: label, provider: w.solana };
  }
  return null;
}

function extractPubkey(
  pk: SolanaPublicKeyLike | null | undefined
): string | null {
  if (!pk) return null;
  const value = typeof pk.toBase58 === "function" ? pk.toBase58() : pk.toString();
  return value && value.length >= 32 ? value : null;
}

export interface WalletButtonProps {
  connectedAddress: string | null;
  onAddressChange: (address: string | null) => void;
  onScanWallet?: (address: string) => void;
}

export function WalletButton({
  connectedAddress,
  onAddressChange,
  onScanWallet,
}: WalletButtonProps) {
  const [detected, setDetected] = useState<DetectedProvider | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showNoWalletTip, setShowNoWalletTip] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const found = detectSolanaProvider();
    setDetected(found);

    if (!found) return;

    const existing = extractPubkey(found.provider.publicKey);
    if (found.provider.isConnected && existing) {
      onAddressChange(existing);
    }

    const handleDisconnect = () => {
      onAddressChange(null);
    };

    const handleAccountChanged = (nextKey: unknown) => {
      const candidate = nextKey as SolanaPublicKeyLike | null | undefined;
      const addr = extractPubkey(candidate);
      onAddressChange(addr);
    };

    found.provider.on?.("disconnect", handleDisconnect);
    found.provider.on?.("accountChanged", handleAccountChanged);

    return () => {
      found.provider.off?.("disconnect", handleDisconnect);
      found.provider.off?.("accountChanged", handleAccountChanged);
      found.provider.removeListener?.("disconnect", handleDisconnect);
      found.provider.removeListener?.("accountChanged", handleAccountChanged);
    };
  }, [onAddressChange]);

  useEffect(() => {
    if (!showNoWalletTip) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setShowNoWalletTip(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showNoWalletTip]);

  const handleConnect = useCallback(async () => {
    setErrorMsg(null);
    const current = detectSolanaProvider() ?? detected;
    setDetected(current);

    if (!current) {
      setShowNoWalletTip((prev) => !prev);
      return;
    }

    setConnecting(true);
    try {
      const res = await current.provider.connect();
      const addr =
        extractPubkey(res?.publicKey) ??
        extractPubkey(current.provider.publicKey);
      if (addr) {
        onAddressChange(addr);
        setShowNoWalletTip(false);
      } else {
        setErrorMsg("Wallet connected without returning a public key.");
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Connection request rejected.";
      setErrorMsg(message);
    } finally {
      setConnecting(false);
    }
  }, [detected, onAddressChange]);

  const handleDisconnect = useCallback(async () => {
    try {
      await detected?.provider.disconnect?.();
    } catch {
      // Ignore provider disconnect errors and clear UI state cleanly
    } finally {
      onAddressChange(null);
    }
  }, [detected, onAddressChange]);

  const handleCopy = useCallback(async () => {
    if (!connectedAddress) return;
    try {
      await navigator.clipboard.writeText(connectedAddress);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  }, [connectedAddress]);

  if (connectedAddress) {
    return (
      <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-[#0d131d] px-2.5 py-1.5 text-xs">
        <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
        <span className="font-mono font-medium text-slate-200 tabular-nums">
          {shortAddress(connectedAddress, 4)}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          title="Copy wallet address"
          className="rounded p-1 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
        </button>
        {onScanWallet && (
          <button
            type="button"
            onClick={() => onScanWallet(connectedAddress)}
            title="Scan connected wallet in Stress Lab"
            className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/25"
          >
            <ScanSearch className="h-3 w-3" />
            <span>Scan</span>
          </button>
        )}
        <button
          type="button"
          onClick={handleDisconnect}
          title="Disconnect wallet"
          className="rounded p-1 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative" ref={popoverRef}>
      <button
        type="button"
        onClick={handleConnect}
        disabled={connecting}
        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0d131d] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:bg-slate-800/80 hover:text-white disabled:opacity-60"
      >
        <Wallet className="h-3.5 w-3.5 text-emerald-400" />
        <span>
          {connecting
            ? "Connecting..."
            : detected
              ? `Connect ${detected.name}`
              : "Connect Wallet"}
        </span>
      </button>

      {errorMsg && (
        <div className="absolute right-0 top-full z-40 mt-2 w-72 rounded-lg border border-rose-500/40 bg-[#0d131d] p-3 text-xs text-rose-300 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-slate-400 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {showNoWalletTip && (
        <div className="absolute right-0 top-full z-40 mt-2 w-80 rounded-xl border border-slate-700 bg-[#0d131d] p-4 text-xs text-slate-300 shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold text-slate-100">
              No Solana Wallet Extension Detected
            </span>
            <button
              type="button"
              onClick={() => setShowNoWalletTip(false)}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="leading-relaxed text-slate-400">
            Install{" "}
            <span className="font-medium text-slate-200">Phantom</span>,{" "}
            <span className="font-medium text-slate-200">Solflare</span>, or{" "}
            <span className="font-medium text-slate-200">Backpack</span> to
            connect with 1 click.
          </p>
          <p className="mt-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2.5 text-[11px] leading-relaxed text-emerald-200">
            No extension required to test TailGuard: switch to the{" "}
            <span className="font-semibold">Wallet Stress Lab</span> tab to
            paste any Solana address or click a preset live wallet / stress
            portfolio.
          </p>
        </div>
      )}
    </div>
  );
}
