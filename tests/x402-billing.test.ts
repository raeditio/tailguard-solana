import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  issueSubscriptionKey,
  verifyHelioWebhookSignature,
  verifySubscriberApiKey,
} from "@/lib/subscriptions";
import {
  BASE_MAINNET_CAIP2,
  BASE_TESTNET_CAIP2,
  SOLANA_MAINNET_CAIP2,
  SOLANA_TESTNET_CAIP2,
  buildAccepts,
  getX402Catalog,
} from "@/lib/x402";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("Subscription API Key & Billing Verification", () => {
  it("issues and verifies a stateless HMAC subscription key", () => {
    const secret = "test-secret-key-32-chars-minimum-length";
    const { apiKey, payload } = issueSubscriptionKey("alice@fund.xyz", 31, secret);

    expect(apiKey.startsWith("tg_live_")).toBe(true);
    expect(payload.sub).toBe("alice@fund.xyz");

    const check = verifySubscriberApiKey(apiKey, { secretOverride: secret });
    expect(check.valid).toBe(true);
    expect(check.mode).toBe("hmac");
    expect(check.subscriberId).toBe("alice@fund.xyz");
  });

  it("rejects expired or tampered HMAC subscription keys", () => {
    const secret = "test-secret-key-32-chars-minimum-length";
    const { apiKey, payload } = issueSubscriptionKey("bob@desk.io", 1, secret);

    // Expired
    const expired = verifySubscriberApiKey(apiKey, {
      secretOverride: secret,
      nowSec: payload.exp + 10,
    });
    expect(expired.valid).toBe(false);
    expect(expired.reason).toMatch(/expired/i);

    // Tampered signature
    const tampered = apiKey.slice(0, -4) + "AAAA";
    const tamperedCheck = verifySubscriberApiKey(tampered, {
      secretOverride: secret,
    });
    expect(tamperedCheck.valid).toBe(false);
  });

  it("supports comma-separated static keys with constant-time comparison", () => {
    const check = verifySubscriberApiKey("tg_static_beta", {
      staticKeysOverride: "tg_static_alpha, tg_static_beta",
    });
    expect(check.valid).toBe(true);
    expect(check.mode).toBe("static");

    const invalid = verifySubscriberApiKey("tg_static_wrong", {
      staticKeysOverride: "tg_static_alpha, tg_static_beta",
    });
    expect(invalid.valid).toBe(false);
  });

  it("verifies MoonPay Commerce (Helio) webhook signatures (bearer & HMAC-SHA256)", () => {
    const secret = "helio-webhook-secret-123";
    const body = JSON.stringify({ event: "CREATED", data: { id: "tx_1" } });
    const sigHex = crypto
      .createHmac("sha256", secret)
      .update(body)
      .digest("hex");

    expect(verifyHelioWebhookSignature(body, secret, secret)).toBe(true);
    expect(verifyHelioWebhookSignature(body, sigHex, secret)).toBe(true);
    expect(verifyHelioWebhookSignature(body, "wrong-sig", secret)).toBe(false);
  });
});

describe("x402 Configuration & Catalog", () => {
  it("fails closed when neither EVM nor Solana payout address is configured", () => {
    delete process.env.X402_PAY_TO_EVM;
    delete process.env.X402_PAY_TO_SOLANA;

    expect(buildAccepts("$0.01")).toEqual([]);
    const catalog = getX402Catalog("https://tailguard-solana-drab.vercel.app");
    expect(catalog.configured).toBe(false);
    expect(catalog.acceptedNetworks).toEqual([]);
    expect(catalog.endpoints).toHaveLength(3);
  });

  it("builds EVM-only, Solana-only, and dual-network accepts cleanly", () => {
    const sampleEvm = "0x1111111111111111111111111111111111111111";
    const sampleSol = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY";

    process.env.X402_NETWORK_MODE = "mainnet";
    process.env.X402_PAY_TO_EVM = sampleEvm;
    delete process.env.X402_PAY_TO_SOLANA;
    expect(buildAccepts("$0.02")).toEqual([
      {
        scheme: "exact",
        price: "$0.02",
        network: BASE_MAINNET_CAIP2,
        payTo: sampleEvm,
      },
    ]);

    delete process.env.X402_PAY_TO_EVM;
    process.env.X402_PAY_TO_SOLANA = sampleSol;
    expect(buildAccepts("$0.01")).toEqual([
      {
        scheme: "exact",
        price: "$0.01",
        network: SOLANA_MAINNET_CAIP2,
        payTo: sampleSol,
      },
    ]);

    process.env.X402_NETWORK_MODE = "testnet";
    process.env.X402_PAY_TO_EVM = sampleEvm;
    process.env.X402_PAY_TO_SOLANA = sampleSol;
    const dual = buildAccepts("$0.03");
    expect(dual).toHaveLength(2);
    expect(dual.map((d) => d.network)).toEqual([
      SOLANA_TESTNET_CAIP2,
      BASE_TESTNET_CAIP2,
    ]);
  });
});
