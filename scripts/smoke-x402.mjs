import { spawn } from "node:child_process";
import path from "node:path";

const PORT = 3148;
const BASE = `http://127.0.0.1:${PORT}`;
const nextBin = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");

const server = spawn(
  process.execPath,
  [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"],
  {
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      NEXT_PUBLIC_APP_URL: BASE,
      X402_FACILITATOR_URL: "https://facilitator.payai.network",
      X402_NETWORK_MODE: "mainnet",
      X402_PAY_TO_EVM: "0x1111111111111111111111111111111111111111",
      X402_PAY_TO_SOLANA: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY",
      TAILGUARD_PRO_API_KEYS: "tg_smoke_test_key_123",
    },
  }
);

let stderr = "";
server.stderr.on("data", (d) => {
  stderr += d.toString();
});

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not start: ${stderr}`);
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

try {
  await waitForServer();
  console.log("[PASS] Next.js server listening on", BASE);

  // 1. /api/v1/x402/catalog
  const catRes = await fetch(`${BASE}/api/v1/x402/catalog`);
  const cat = await catRes.json();
  assert(
    catRes.status === 200 &&
      cat.configured === true &&
      cat.endpoints?.length === 3 &&
      cat.acceptedNetworks?.length === 2,
    `catalog invalid: ${JSON.stringify(cat)}`
  );
  console.log(
    `[PASS] GET /api/v1/x402/catalog -> configured=${cat.configured}, networks=${cat.acceptedNetworks.map((n) => n.network).join(", ")}, endpoints=${cat.endpoints.length}`
  );

  // 2. Unpaid /api/v1/x402/scanner -> HTTP 402 + PAYMENT-REQUIRED
  const unpaidRes = await fetch(
    `${BASE}/api/v1/x402/scanner?duration=24h&tradeSizeUsd=10000&maxSlippagePct=2`
  );
  const paymentRequiredHeader = unpaidRes.headers.get("payment-required");
  const unpaidBody = await unpaidRes.text();
  assert(
    unpaidRes.status === 402 && Boolean(paymentRequiredHeader),
    `Expected 402 + payment-required header, got status=${unpaidRes.status}, body=${unpaidBody.slice(0, 300)}`
  );
  const decoded402 = JSON.parse(
    Buffer.from(paymentRequiredHeader, "base64").toString("utf8")
  );
  assert(
    Array.isArray(decoded402.accepts) && decoded402.accepts.length >= 1,
    `Decoded PAYMENT-REQUIRED missing accepts: ${JSON.stringify(decoded402)}`
  );
  console.log(
    `[PASS] GET /api/v1/x402/scanner (unpaid) -> HTTP 402 with ${decoded402.accepts.length} USDC payment option(s): ${decoded402.accepts.map((a) => `${a.network}:${a.amount}`).join(", ")}`
  );

  // 3. Subscribed /api/v1/x402/scanner -> HTTP 200 + X-TailGuard-Billing: subscription
  const subRes = await fetch(
    `${BASE}/api/v1/x402/scanner?duration=24h&tradeSizeUsd=10000&maxSlippagePct=2`,
    { headers: { "x-tailguard-api-key": "tg_smoke_test_key_123" } }
  );
  const subJson = await subRes.json();
  assert(
    subRes.status === 200 &&
      subRes.headers.get("x-tailguard-billing") === "subscription" &&
      Array.isArray(subJson.items) &&
      subJson.items.length > 0,
    `Subscription call failed: status=${subRes.status}, body=${JSON.stringify(subJson).slice(0, 250)}`
  );
  console.log(
    `[PASS] GET /api/v1/x402/scanner (subscription key) -> HTTP 200, X-TailGuard-Billing=${subRes.headers.get("x-tailguard-billing")}, pools=${subJson.items.length}`
  );

  // 4. Existing free /api/scanner untouched
  const freeRes = await fetch(`${BASE}/api/scanner?duration=24h&tradeSizeUsd=10000&maxSlippagePct=2`);
  const freeJson = await freeRes.json();
  assert(freeRes.status === 200 && Array.isArray(freeJson.items), "Free /api/scanner broken");
  console.log(`[PASS] GET /api/scanner (free hackathon UI route) -> HTTP 200, pools=${freeJson.items.length}`);

  // 5. /developers page renders 200
  const devRes = await fetch(`${BASE}/developers`);
  const devHtml = await devRes.text();
  assert(devRes.status === 200 && devHtml.includes("TailGuard x402 API"), "/developers SSR failed");
  console.log("[PASS] GET /developers -> HTTP 200 SSR verified");

  console.log("\nALL 5 LIVE x402 + BILLING CHECKS PASSED!");
} finally {
  server.kill("SIGTERM");
}
