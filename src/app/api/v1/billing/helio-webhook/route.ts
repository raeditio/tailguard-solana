import { NextRequest, NextResponse } from "next/server";
import {
  issueSubscriptionKey,
  verifyHelioWebhookSignature,
} from "@/lib/subscriptions";

export const dynamic = "force-dynamic";

interface HelioWebhookPayload {
  event?: string;
  transactionObject?: {
    id?: string;
    meta?: {
      transactionStatus?: string;
      customerDetails?: {
        email?: string;
      };
      senderPK?: string;
    };
  };
  data?: {
    id?: string;
    customerEmail?: string;
    senderAddress?: string;
    subscriptionId?: string;
  };
}

const ACTIVE_EVENTS = new Set([
  "CREATED",
  "STARTED",
  "RENEWED",
  "subscription.started",
  "subscription.renewed",
]);

export async function POST(request: NextRequest) {
  const webhookSecret = process.env.HELIO_WEBHOOK_SECRET?.trim() ?? "";
  const subSecret = process.env.TAILGUARD_SUBSCRIPTION_SECRET?.trim() ?? "";

  if (!webhookSecret || !subSecret) {
    return NextResponse.json(
      {
        error:
          "Billing webhook is not configured. Set HELIO_WEBHOOK_SECRET and TAILGUARD_SUBSCRIPTION_SECRET.",
      },
      { status: 503 }
    );
  }

  const rawBody = await request.text();
  const signature =
    request.headers.get("x-helio-signature") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    request.headers.get("x-webhook-secret");

  if (!verifyHelioWebhookSignature(rawBody, signature, webhookSecret)) {
    return NextResponse.json(
      { error: "Invalid webhook signature." },
      { status: 401 }
    );
  }

  let body: HelioWebhookPayload;
  try {
    body = JSON.parse(rawBody) as HelioWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const eventName = (body.event ?? "").trim();
  if (eventName && !ACTIVE_EVENTS.has(eventName)) {
    return NextResponse.json({
      received: true,
      ignored: true,
      event: eventName,
    });
  }

  const subscriberId =
    body.transactionObject?.meta?.customerDetails?.email ||
    body.transactionObject?.meta?.senderPK ||
    body.data?.customerEmail ||
    body.data?.senderAddress ||
    body.data?.subscriptionId ||
    body.transactionObject?.id ||
    body.data?.id ||
    "helio-subscriber";

  const { apiKey, payload } = issueSubscriptionKey(subscriberId, 31, subSecret);

  return NextResponse.json({
    received: true,
    event: eventName || "CREATED",
    subscriberId: payload.sub,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
    apiKey,
    usageHeader: "x-tailguard-api-key",
  });
}
