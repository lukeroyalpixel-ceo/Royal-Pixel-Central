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

async function assert(condition, message) {
  if (!condition) throw new Error(message);
}

try {
  await waitForServer();

  const healthResponse = await fetch(baseUrl + "/health");
  const health = await healthResponse.json();
  await assert(healthResponse.status === 200, "Health endpoint did not return 200.");
  await assert(health.status === "ok", "Health endpoint returned an unexpected payload.");

  const pageResponse = await fetch(baseUrl + "/");
  const page = await pageResponse.text();
  await assert(pageResponse.status === 200, "Frontend route did not return 200.");
  await assert(page.includes("<html") || page.includes("<!doctype html"), "Frontend response is not HTML.");

  const assetMatch = page.match(/(?:src|href)="([^"]+\.(?:js|css))"/);
  await assert(Boolean(assetMatch), "Built frontend did not include a JS or CSS asset.");

  const assetPath = assetMatch[1].startsWith("http")
    ? assetMatch[1]
    : new URL(assetMatch[1], baseUrl).href;
  const assetResponse = await fetch(assetPath);
  await assert(assetResponse.status === 200, "Built frontend asset did not return 200.");

  const unknownApiResponse = await fetch(baseUrl + "/.netlify/functions/not-a-real-endpoint");
  const unknownApi = await unknownApiResponse.json();
  await assert(unknownApiResponse.status === 404, "Unknown API endpoint did not return 404.");
  await assert(unknownApi.success === false, "Unknown API endpoint returned an unexpected payload.");

  const invalidMethodResponse = await fetch(baseUrl + "/", { method: "POST" });
  await assert(invalidMethodResponse.status === 405, "Static route accepted an unsupported HTTP method.");

  process.stdout.write("Smoke tests passed: health, frontend, asset delivery, API 404, and method handling.\n");
} finally {
  child.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => child.once("exit", resolve)),
    delay(3000),
  ]);
  if (child.exitCode === null) child.kill("SIGKILL");
}
