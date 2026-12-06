import crypto from "node:crypto";

const KEY_PREFIX = "tg_live_";

export interface SubscriptionPayload {
  sub: string;
  tier: "pro";
  iat: number;
  exp: number;
}

export interface KeyVerificationResult {
  valid: boolean;
  reason?: string;
  mode?: "static" | "hmac";
  subscriberId?: string;
  expiresAt?: number;
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function signPayload(encodedPayload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

export function issueSubscriptionKey(
  subscriberId: string,
  durationDays = 31,
  secretOverride?: string
): { apiKey: string; payload: SubscriptionPayload } {
  const secret = (
    secretOverride ??
    process.env.TAILGUARD_SUBSCRIPTION_SECRET ??
    ""
  ).trim();
  if (!secret) {
    throw new Error("TAILGUARD_SUBSCRIPTION_SECRET is not configured.");
  }

  const cleanSub = subscriberId.trim();
  if (!cleanSub) {
    throw new Error("Subscriber ID must be non-empty.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const safeDays = Math.max(1, Math.min(3650, Math.floor(durationDays)));
  const payload: SubscriptionPayload = {
    sub: cleanSub,
    tier: "pro",
    iat: nowSec,
    exp: nowSec + safeDays * 86_400,
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(encoded, secret);
  return {
    apiKey: `${KEY_PREFIX}${encoded}.${sig}`,
    payload,
  };
}

export function verifySubscriberApiKey(
  rawKey: string | null | undefined,
  options?: {
    staticKeysOverride?: string;
    secretOverride?: string;
    nowSec?: number;
  }
): KeyVerificationResult {
  const key = (rawKey ?? "").trim();
  if (!key) {
    return { valid: false, reason: "Missing API key" };
  }

  // 1. Check static comma-separated keys (constant-time comparison across every entry)
  const staticListRaw = (
    options?.staticKeysOverride ??
    process.env.TAILGUARD_PRO_API_KEYS ??
    ""
  ).trim();
  if (staticListRaw) {
    const staticKeys = staticListRaw
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    let matchedStatic = false;
    for (const candidate of staticKeys) {
      if (constantTimeEquals(key, candidate)) {
        matchedStatic = true;
      }
    }
    if (matchedStatic) {
      return { valid: true, mode: "static", subscriberId: "static-key" };
    }
  }

  // 2. Check stateless HMAC-SHA256 expiring subscription keys (`tg_live_<b64url>.<sig>`)
  if (!key.startsWith(KEY_PREFIX)) {
    return { valid: false, reason: "Invalid API key format" };
  }

  const secret = (
    options?.secretOverride ??
    process.env.TAILGUARD_SUBSCRIPTION_SECRET ??
    ""
  ).trim();
  if (!secret) {
    return { valid: false, reason: "Subscription secret not configured" };
  }

  const rest = key.slice(KEY_PREFIX.length);
  const dotIdx = rest.indexOf(".");
  if (dotIdx <= 0 || dotIdx === rest.length - 1) {
    return { valid: false, reason: "Malformed subscription key" };
  }

  const encoded = rest.slice(0, dotIdx);
  const providedSig = rest.slice(dotIdx + 1);
  const expectedSig = signPayload(encoded, secret);

  if (!constantTimeEquals(providedSig, expectedSig)) {
    return { valid: false, reason: "Invalid subscription signature" };
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<SubscriptionPayload>;

    if (
      typeof decoded.sub !== "string" ||
      !decoded.sub ||
      typeof decoded.exp !== "number" ||
      !Number.isFinite(decoded.exp)
    ) {
      return { valid: false, reason: "Invalid subscription payload" };
    }

    const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000);
    if (nowSec >= decoded.exp) {
      return {
        valid: false,
        reason: "Subscription key expired",
        subscriberId: decoded.sub,
        expiresAt: decoded.exp,
      };
    }

    return {
      valid: true,
      mode: "hmac",
      subscriberId: decoded.sub,
      expiresAt: decoded.exp,
    };
  } catch {
    return { valid: false, reason: "Corrupt subscription payload" };
  }
}

export function verifyHelioWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secretOverride?: string
): boolean {
  const secret = (
    secretOverride ??
    process.env.HELIO_WEBHOOK_SECRET ??
    ""
  ).trim();
  if (!secret) return false;

  const provided = (signatureHeader ?? "").trim();
  if (!provided) return false;

  // Accept raw bearer/shared secret OR HMAC-SHA256 hex/base64 signature of rawBody
  if (constantTimeEquals(provided, secret)) {
    return true;
  }

  const hmacHex = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  if (constantTimeEquals(provided, hmacHex)) {
    return true;
  }

  const hmacB64 = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");
  return constantTimeEquals(provided, hmacB64);
}
