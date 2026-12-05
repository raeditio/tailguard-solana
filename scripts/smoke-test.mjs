import { spawn } from "node:child_process";
import path from "node:path";

const PORT = 3142;
const BASE = `http://127.0.0.1:${PORT}`;
const nextBin = path.resolve(process.cwd(), "node_modules", "next", "dist", "bin", "next");

const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, NEXT_PUBLIC_APP_URL: BASE },
});

let stderr = "";
server.stderr.on("data", (d) => {
  stderr += d.toString();
});

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server failed to start within ${timeoutMs}ms. stderr: ${stderr}`);
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

try {
  await waitForServer();
  console.log("[PASS] Next.js server listening on", BASE);

  // 1. /api/health
  const healthRes = await fetch(`${BASE}/api/health`);
  const health = await healthRes.json();
  assert(healthRes.ok && health.status === "ok", "health endpoint ok");
  console.log(`[PASS] /api/health -> tier=${health.dataSourceTier}`);

  // 2. /actions.json
  const actionsRes = await fetch(`${BASE}/actions.json`);
  const actions = await actionsRes.json();
  assert(actionsRes.ok && Array.isArray(actions.rules), "actions.json valid");
  assert(actionsRes.headers.get("x-action-version") === "2.4", "X-Action-Version 2.4 header");
  assert(
    (actionsRes.headers.get("access-control-expose-headers") || "").includes("X-Action-Version"),
    "Access-Control-Expose-Headers includes X-Action-Version"
  );
  console.log("[PASS] /actions.json -> Solana Actions v2.4 headers verified");

  // 3. /api/scanner
  const scanRes = await fetch(`${BASE}/api/scanner?duration=24h&tradeSizeUsd=10000&maxSlippagePct=2`);
  const scan = await scanRes.json();
  assert(scanRes.ok && Array.isArray(scan.items) && scan.items.length > 0, `scanner returned items (got ${scanRes.status}: ${JSON.stringify(scan).slice(0, 200)})`);
  const top = scan.items[0];
  console.log(
    `[PASS] /api/scanner -> ${scan.items.length} live Solana pools (top: ${top.pool.baseToken.symbol}, TVL=$${Math.round(top.execution.totalLiquidityUsd)}, Score=${top.assessment.overallScore}, Verdict=${top.assessment.verdict})`
  );

  // 4. /api/token/JUP
  const jupMint = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
  const tokRes = await fetch(`${BASE}/api/token/${jupMint}?tradeSizeUsd=25000&maxSlippagePct=2`);
  const tok = await tokRes.json();
  assert(tokRes.ok && tok.pools.length > 0, `token audit returned pools (${tokRes.status})`);
  assert(tok.ohlcv.length >= 10, `token audit returned OHLCV candles (got ${tok.ohlcv.length})`);
  assert(tok.tailStats && tok.tailStats.cvar95Pct >= tok.tailStats.var95Pct, "CVaR95 >= VaR95");
  console.log(
    `[PASS] /api/token/JUP -> price=$${tok.spotPriceUsd.toFixed(4)}, pools=${tok.pools.length}, candles=${tok.ohlcv.length}, VaR95=${tok.tailStats.var95Pct.toFixed(2)}%, CVaR95=${tok.tailStats.cvar95Pct.toFixed(2)}%, BetaSOL=${tok.tailStats.betaToSol?.toFixed(2)}, JupiterAvail=${tok.jupiter.available}`
  );

  // 5. /api/actions/guard
  const blinkRes = await fetch(`${BASE}/api/actions/guard?mint=${jupMint}&maxSlippagePct=2`);
  const blink = await blinkRes.json();
  assert(blinkRes.ok && blink.type === "action" && blink.links?.actions?.length >= 2, "Blink GET valid");
  console.log(`[PASS] /api/actions/guard -> "${blink.title}" | ${blink.description.slice(0, 110)}...`);

  // 6. POST /api/portfolio
  const portRes = await fetch(`${BASE}/api/portfolio`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      maxSlippagePct: 2,
      customHoldings: [
        { mint: "So11111111111111111111111111111111111111112", uiAmount: 50 },
        { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", uiAmount: 8000 },
        { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", uiAmount: 250000000 },
        { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", uiAmount: 3000 },
      ],
    }),
  });
  const port = await portRes.json();
  assert(portRes.ok && port.positions.length >= 3, `portfolio returned positions (${portRes.status}: ${JSON.stringify(port).slice(0, 200)})`);
  assert(port.stressScenarios.length === 3, "3 SOL crash stress scenarios present");
  console.log(
    `[PASS] /api/portfolio -> Gross=$${Math.round(port.totalGrossValueUsd)}, NetExit=$${Math.round(port.totalNetLiquidationValueUsd)}, PortVol=${port.portfolioVolatilityPct?.toFixed(1)}%, VaR95=${port.portfolioVar95Pct?.toFixed(2)}%, CVaR95=${port.portfolioCvar95Pct?.toFixed(2)}%, CorrSize=${port.correlationMatrix.symbols.length}x${port.correlationMatrix.symbols.length}`
  );

  // 7. Render root HTML page
  const htmlRes = await fetch(`${BASE}/`);
  const html = await htmlRes.text();
  assert(htmlRes.ok && html.includes("TailGuard") && html.includes("CoinGecko"), "Root SSR page renders with TailGuard & CoinGecko attribution");
  console.log("[PASS] GET / -> SSR HTML verified with TailGuard & CoinGecko attribution");

  console.log("\nALL 7 LIVE END-TO-END CHECKS PASSED!");
} finally {
  server.kill("SIGTERM");
}
