import { afterEach, describe, expect, it } from "vitest";
import { SOL_MINT, USDC_MINT } from "../src/lib/coingecko";
import { getJupiterFeeConfig, resolveFeeAccountForMint } from "../src/lib/jupiter";
import {
  BASE_USDC_CONTRACT,
  ERC20_TRANSFER_TOPIC,
  SOLANA_USDC_MINT,
  extractBaseUsdcTransferAmount,
  extractSolanaUsdcTransferAmount,
  validateWebhookUrl,
} from "../src/lib/usdc-claim";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("Jupiter referral fee config", () => {
  it("clamps JUPITER_PLATFORM_FEE_BPS to 0..200 and validates Solana addresses", () => {
    process.env.JUPITER_PLATFORM_FEE_BPS = "350";
    process.env.JUPITER_FEE_ACCOUNT_USDC = "BmexUhgK8CywtA4rKyJiv5mTYXkRFE4E81M9PzdEnViw";
    process.env.JUPITER_FEE_ACCOUNT_SOL = "invalid-address";
    process.env.JUPITER_FEE_ACCOUNT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

    const cfg = getJupiterFeeConfig();
    expect(cfg.platformFeeBps).toBe(200);
    expect(cfg.feeAccountUsdc).toBe("BmexUhgK8CywtA4rKyJiv5mTYXkRFE4E81M9PzdEnViw");
    expect(cfg.feeAccountSol).toBeNull();
    expect(resolveFeeAccountForMint(USDC_MINT)).toBe(
      "BmexUhgK8CywtA4rKyJiv5mTYXkRFE4E81M9PzdEnViw"
    );
    expect(resolveFeeAccountForMint(SOL_MINT)).toBe(
      "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"
    );
  });
});

describe("USDC prepaid claim verification helpers", () => {
  it("extracts Base USDC ERC-20 transfer amount for recipient", () => {
    const recipient = "0x4ce304cdd013106f7f3b5ec572777aec01f7c3b2";
    const paddedRecipient =
      "0x0000000000000000000000004ce304cdd013106f7f3b5ec572777aec01f7c3b2";
    // 5_000_000 = 0x4c4b40 (5.0 USDC)
    const logs = [
      {
        address: BASE_USDC_CONTRACT,
        topics: [ERC20_TRANSFER_TOPIC, "0x0000000000000000000000001111111111111111111111111111111111111111", paddedRecipient],
        data: "0x00000000000000000000000000000000000000000000000000000000004c4b40",
      },
      {
        address: "0x0000000000000000000000000000000000000001",
        topics: [ERC20_TRANSFER_TOPIC, "0x0", paddedRecipient],
        data: "0x0000000000000000000000000000000000000000000000000000000005f5e100",
      },
    ];

    expect(extractBaseUsdcTransferAmount(logs, recipient)).toBe(5);
  });

  it("extracts Solana SPL USDC net received amount for expected owner", () => {
    const owner = "BmexUhgK8CywtA4rKyJiv5mTYXkRFE4E81M9PzdEnViw";
    const txResult = {
      meta: {
        err: null,
        preTokenBalances: [
          {
            accountIndex: 2,
            mint: SOLANA_USDC_MINT,
            owner,
            uiTokenAmount: { amount: "1000000" },
          },
        ],
        postTokenBalances: [
          {
            accountIndex: 2,
            mint: SOLANA_USDC_MINT,
            owner,
            uiTokenAmount: { amount: "6500000" },
          },
        ],
      },
    };

    expect(extractSolanaUsdcTransferAmount(txResult, owner)).toBe(5.5);
  });

  it("rejects non-HTTPS and local/private webhook URLs", () => {
    expect(validateWebhookUrl("http://discord.com/api/webhooks/1/2").valid).toBe(false);
    expect(validateWebhookUrl("https://localhost/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://127.0.0.1/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://192.168.1.10/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://172.16.0.5/hook").valid).toBe(false);
    expect(validateWebhookUrl("https://discord.com/api/webhooks/123/abc").valid).toBe(true);
  });
});
