import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SERVER_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIRECTORY = path.resolve(SERVER_DIRECTORY, "..");
const FUNCTIONS_DIRECTORY = path.join(PROJECT_DIRECTORY, "netlify", "functions");
const DIST_DIRECTORY = path.join(PROJECT_DIRECTORY, "dist");
const INDEX_FILE = path.join(DIST_DIRECTORY, "index.html");
const API_PREFIX = "/.netlify/functions/";
const MAX_REQUEST_BYTES = 24 * 1024 * 1024;

// Internal utilities, empty placeholders, and diagnostic functions are excluded.
const ALLOWED_FUNCTIONS = new Set([
  "assign-project",
  "complete-password-change",
  "create-employee",
  "create-project",
  "generate-report",
  "get-application-departments",
  "get-applications",
  "get-dashboard",
  "get-departments",
  "get-disciplinary-records",
  "get-employee-options",
  "get-employees",
  "get-projects",
  "get-policies",
  "personnel-requests",
  "download-policy",
  "get-requests",
  "remove-project-assignment",
  "reset-employee-password",
  "submit-application",
  "submit-request",
  "update-application",
  "update-department",
  "update-employee",
  "update-project",
  "update-request",
]);

const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Pragma": "no-cache",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  });
  response.end(JSON.stringify(payload));
}

async function readRequestBody(request) {
  const chunks = [];
  let totalBytes = 0;
  let exceedsLimit = false;

  // Continue consuming the request after the limit is crossed so the
  // connection remains usable for the 413 response.
  for await (const chunk of request) {
    totalBytes += chunk.length;

    if (totalBytes > MAX_REQUEST_BYTES) {
      exceedsLimit = true;
      chunks.length = 0;
      continue;
    }

    if (!exceedsLimit) {
      chunks.push(chunk);
    }
  }

  if (exceedsLimit) {
    const error = new Error("Request body is too large.");
    error.statusCode = 413;
    throw error;
  }

  return Buffer.concat(chunks).toString("utf8");
}

async function handleFunctionRequest(request, response, requestUrl) {
  const functionName = requestUrl.pathname
    .slice(API_PREFIX.length)
    .replace(/\/$/, "");

  if (
    !functionName ||
    functionName.includes("/") ||
    !ALLOWED_FUNCTIONS.has(functionName)
  ) {
    sendJson(response, 404, {
      success: false,
      error: "The requested API endpoint was not found.",
    });
    return;
  }

  try {
    // Read and validate the body before importing a handler. This allows
    // oversized requests to receive a 413 without initializing app services.
    const body = await readRequestBody(request);

    const functionPath = path.join(
      FUNCTIONS_DIRECTORY,
      functionName + ".mjs"
    );
    const functionModule = await import(pathToFileURL(functionPath).href);
    const handler = functionModule.handler;

    if (typeof handler !== "function") {
      throw new Error("The " + functionName + " endpoint has no handler export.");
    }
    const queryStringParameters = Object.fromEntries(
      requestUrl.searchParams.entries()
    );

    // Adapt Node HTTP requests to the event shape used by the existing handlers.
    const event = {
      httpMethod: request.method,
      headers: request.headers,
      body,
      isBase64Encoded: false,
      path: requestUrl.pathname,
      rawUrl: requestUrl.href,
      queryStringParameters,
    };

    const result = await handler(event);
    const statusCode = Number(result?.statusCode) || 200;
    const responseHeaders = result?.headers || {};

    for (const [name, value] of Object.entries(responseHeaders)) {
      if (value !== undefined && value !== null) {
        response.setHeader(name, value);
      }
    }

    // Authenticated employee, application, request, and report data must
    // not be stored by browsers or intermediary caches.
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Pragma", "no-cache");
    response.setHeader(
      "Referrer-Policy",
      "strict-origin-when-cross-origin"
    );
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");

    if (statusCode === 204 || statusCode === 304) {
      response.writeHead(statusCode);
      response.end();
      return;
    }

    response.writeHead(statusCode);

    if (result?.isBase64Encoded) {
      response.end(Buffer.from(result.body || "", "base64"));
      return;
    }

    response.end(result?.body ?? "");
  } catch (error) {
    if (error?.statusCode === 413) {
      sendJson(response, 413, {
        success: false,
        error: "The submitted data is too large.",
      });
      return;
    }

    console.error("API endpoint error (" + functionName + "):", error);

    if (!response.headersSent) {
      sendJson(response, 500, {
        success: false,
        error: "The server could not complete this request.",
      });
    } else {
      response.destroy();
    }
  }
}

async function serveStaticFile(request, response, requestUrl) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, {
      success: false,
      error: "Method not allowed.",
    });
    return;
  }

  if (!existsSync(INDEX_FILE)) {
    sendJson(response, 503, {
      success: false,
      error: "The frontend build was not found. Run the production build first.",
    });
    return;
  }

  let decodedPath;

  try {
    decodedPath = decodeURIComponent(requestUrl.pathname);
  } catch {
    sendJson(response, 400, {
      success: false,
      error: "Invalid URL path.",
    });
    return;
  }

  const relativePath = decodedPath === "/"
    ? "index.html"
    : decodedPath.replace(/^\/+/, "");
  const filePath = path.resolve(DIST_DIRECTORY, relativePath);
  const safePrefix = path.resolve(DIST_DIRECTORY) + path.sep;

  if (filePath !== INDEX_FILE && !filePath.startsWith(safePrefix)) {
    sendJson(response, 403, {
      success: false,
      error: "Access denied.",
    });
    return;
  }

  let targetPath = filePath;

  if (!existsSync(targetPath) || !statSync(targetPath).isFile()) {
    // React routes load the app; missing assets remain real 404 responses.
    if (path.extname(decodedPath)) {
      sendJson(response, 404, {
        success: false,
        error: "File not found.",
      });
      return;
    }

    targetPath = INDEX_FILE;
  }

  const extension = path.extname(targetPath).toLowerCase();
  const isIndex = targetPath === INDEX_FILE;
  const headers = {
    "Content-Type": CONTENT_TYPES[extension] || "application/octet-stream",
    "Cache-Control": isIndex ? "no-cache" : "public, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "Content-Length": statSync(targetPath).size,
  };

  response.writeHead(200, headers);

  if (request.method === "HEAD") {
    response.end();
    return;
  }

  createReadStream(targetPath).pipe(response);
}

const server = createServer(
  {
    maxHeaderSize: 16 * 1024,
  },
  async (request, response) => {
    try {
      // The handlers do not need the incoming Host header to resolve paths.
      // Use a fixed base URL so an untrusted Host value cannot influence URL parsing.
      const requestUrl = new URL(request.url || "/", "http://localhost");

      if (requestUrl.pathname === "/health") {
        sendJson(response, 200, {
          status: "ok",
          service: "Royal Pixel Central",
        });
        return;
      }

      if (requestUrl.pathname.startsWith(API_PREFIX)) {
        await handleFunctionRequest(request, response, requestUrl);
        return;
      }

      await serveStaticFile(request, response, requestUrl);
    } catch (error) {
      console.error("Unhandled HTTP request error:", error);

      if (!response.headersSent) {
        sendJson(response, 400, {
          success: false,
          error: "The request could not be processed.",
        });
      } else {
        response.destroy();
      }
    }
  }
);

// Set explicit limits for slow or oversized HTTP requests.
server.headersTimeout = 20_000;
server.requestTimeout = 120_000;
server.keepAliveTimeout = 5_000;
server.maxHeadersCount = 100;
server.maxRequestsPerSocket = 1_000;

const configuredPort = process.env.PORT;
const port = configuredPort
  ? (/^\d+$/.test(configuredPort) ? Number(configuredPort) : configuredPort)
  : 3000;

const onListening = () => {
  console.log("Royal Pixel Central server listening on " + port + ".");
};

// Passenger may provide either a numeric TCP port or a Unix socket path.
if (typeof port === "string") {
  server.listen(port, onListening);
} else {
  server.listen(port, "0.0.0.0", onListening);
}

// Allow Plesk and other process managers to stop the app cleanly.
let isShuttingDown = false;

function shutDown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log("Received " + signal + "; shutting down gracefully.");

  const forceShutdown = setTimeout(() => {
    console.error("Graceful shutdown timed out; closing remaining connections.");
    server.closeAllConnections();
    process.exit(1);
  }, 10_000);

  forceShutdown.unref();

  server.close((error) => {
    clearTimeout(forceShutdown);

    if (error) {
      console.error("Server shutdown failed:", error);
      process.exitCode = 1;
      return;
    }

    console.log("Royal Pixel Central server stopped.");
  });
}

process.on("SIGTERM", () => shutDown("SIGTERM"));
process.on("SIGINT", () => shutDown("SIGINT"));
