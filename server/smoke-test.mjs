import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const port = 4179;
const baseUrl = "http://127.0.0.1:" + port;

const child = spawn(process.execPath, [path.join(scriptDirectory, "index.mjs")], {
  cwd: projectDirectory,
  env: { ...process.env, PORT: String(port) },
  stdio: ["ignore", "pipe", "pipe"],
});

let childOutput = "";
child.stdout.on("data", (chunk) => {
  childOutput += chunk.toString();
});
child.stderr.on("data", (chunk) => {
  childOutput += chunk.toString();
});

async function waitForServer() {
  const deadline = Date.now() + 15000;

  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error("Server exited before becoming ready.\n" + childOutput);
    }

    try {
      const response = await fetch(baseUrl + "/health");
      if (response.ok) return;
    } catch {
      // The server has not started listening yet.
    }

    await delay(250);
  }

  throw new Error("Server did not become ready.\n" + childOutput);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

try {
  await waitForServer();

  const healthResponse = await fetch(baseUrl + "/health");
  const health = await healthResponse.json();
  assert(healthResponse.status === 200, "Health endpoint did not return 200.");
  assert(health.status === "ok", "Health endpoint returned an unexpected payload.");

  const pageResponse = await fetch(baseUrl + "/");
  const page = await pageResponse.text();
  assert(pageResponse.status === 200, "Frontend route did not return 200.");
  assert(
    page.includes("<html") || page.includes("<!doctype html"),
    "Frontend response is not HTML."
  );
  assert(
    pageResponse.headers.get("x-frame-options") === "DENY",
    "Frontend responses did not prevent framing."
  );

  const assetMatch = page.match(/(?:src|href)="([^"]+\.(?:js|css))"/);
  assert(Boolean(assetMatch), "Built frontend did not include a JS or CSS asset.");

  const assetPath = assetMatch[1].startsWith("http")
    ? assetMatch[1]
    : new URL(assetMatch[1], baseUrl).href;
  const assetResponse = await fetch(assetPath);
  assert(assetResponse.status === 200, "Built frontend asset did not return 200.");

  const appRouteResponse = await fetch(baseUrl + "/dashboard");
  const appRoute = await appRouteResponse.text();
  assert(appRouteResponse.status === 200, "Client-side app route did not return 200.");
  assert(
    appRoute.includes("<html") || appRoute.includes("<!doctype html"),
    "Client-side app route did not receive the frontend document."
  );

  const headResponse = await fetch(baseUrl + "/", { method: "HEAD" });
  assert(headResponse.status === 200, "HEAD request for frontend did not return 200.");
  assert((await headResponse.text()) === "", "HEAD request unexpectedly returned a body.");

  const missingAssetResponse = await fetch(baseUrl + "/assets/does-not-exist.js");
  assert(missingAssetResponse.status === 404, "Missing frontend asset did not return 404.");

  const traversalResponse = await fetch(baseUrl + "/%2e%2e%2fpackage.json");
  assert(
    traversalResponse.status === 403,
    "Encoded path traversal was not blocked."
  );

  const unknownApiResponse = await fetch(
    baseUrl + "/.netlify/functions/not-a-real-endpoint"
  );
  const unknownApi = await unknownApiResponse.json();
  assert(unknownApiResponse.status === 404, "Unknown API endpoint did not return 404.");
  assert(unknownApi.success === false, "Unknown API endpoint returned an unexpected payload.");
  assert(
    unknownApiResponse.headers.get("cache-control") === "no-store",
    "API responses did not include the no-store cache policy."
  );
  assert(
    unknownApiResponse.headers.get("referrer-policy") ===
      "strict-origin-when-cross-origin",
    "API responses did not include the expected referrer policy."
  );
  assert(
    unknownApiResponse.headers.get("x-frame-options") === "DENY",
    "API responses did not prevent framing."
  );

  const oversizedBodyResponse = await fetch(
    baseUrl + "/.netlify/functions/get-application-departments",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "x".repeat(24 * 1024 * 1024 + 1),
    }
  );
  const oversizedBody = await oversizedBodyResponse.json();
  assert(
    oversizedBodyResponse.status === 413,
    "Oversized API request did not return 413."
  );
  assert(
    oversizedBody.success === false,
    "Oversized API request returned an unexpected payload."
  );
  assert(
    oversizedBodyResponse.headers.get("x-frame-options") === "DENY",
    "Oversized API errors did not include anti-framing protection."
  );
  assert(
    oversizedBodyResponse.headers.get("cache-control") === "no-store",
    "Oversized API errors did not include the no-store cache policy."
  );

  const invalidMethodResponse = await fetch(baseUrl + "/", { method: "POST" });
  assert(
    invalidMethodResponse.status === 405,
    "Static route accepted an unsupported HTTP method."
  );

  process.stdout.write(
    "Smoke tests passed: health, frontend, asset delivery, SPA routing, HEAD handling, missing assets, path traversal protection, API 404, oversized request handling, and method handling.\n"
  );
} finally {
  child.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    delay(3000),
  ]);
  if (child.exitCode === null) child.kill("SIGKILL");
}
