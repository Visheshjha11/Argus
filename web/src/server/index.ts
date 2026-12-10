import dotenv from "dotenv";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PythonInferenceBridge } from "./pythonBridge.js";
import { createApiRouter } from "./routes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(__dirname, "../..");
const ARGUS_ROOT = path.resolve(WEB_ROOT, "..");

// Load NASA_API_KEY and optional overrides from the parent Argus .env file.
dotenv.config({ path: path.join(ARGUS_ROOT, ".env") });

async function startServer(): Promise<void> {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const runningCompiled = path.basename(path.resolve(__dirname, "..")) === "dist";
  const isProd = process.env.NODE_ENV === "production" || (process.env.NODE_ENV !== "development" && runningCompiled);

  app.use(express.json({ limit: "1mb" }));

  const bridge = new PythonInferenceBridge();

  app.use("/api", createApiRouter(bridge, ARGUS_ROOT));

  if (isProd) {
    const clientDir = path.join(WEB_ROOT, "dist/client");
    app.use(express.static(clientDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(clientDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: path.join(WEB_ROOT, "vite.config.ts"),
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(port, () => {
    console.log(`Argus Web GUI running at http://localhost:${port} (${isProd ? "production" : "development"})`);
  });

  const shutdown = () => {
    bridge.dispose();
    server.close(() => process.exit(0));
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer().catch((err) => {
  console.error("Failed to start Argus Web GUI:", err);
  process.exit(1);
});
