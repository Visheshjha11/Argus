import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response, Router } from "express";
import { Router as createRouter } from "express";

/**
 * Password gate for the Dataset and Model sections.
 * The password comes from ARGUS_PASSWORD in the parent .env file and falls back to the default below.
 * Sessions are in-memory, so restarting the server signs everyone out.
 */
const DEFAULT_PASSWORD = "argusaiaiml";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const sessions = new Map<string, number>();

const digest = (value: string) => createHash("sha256").update(value).digest();

function passwordMatches(candidate: string): boolean {
  const expected = process.env.ARGUS_PASSWORD?.trim() || DEFAULT_PASSWORD;
  return timingSafeEqual(digest(candidate), digest(expected));
}

function tokenFrom(req: Request): string {
  const header = req.header("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7).trim() : "";
}

function isValidSession(token: string): boolean {
  const expires = sessions.get(token);
  if (!expires) return false;
  if (expires < Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (isValidSession(tokenFrom(req))) {
    next();
    return;
  }
  res.status(401).json({ error: "Password required." });
}

export function createAuthRouter(): Router {
  const router = createRouter();
  let failures = 0;
  let lockedUntil = 0;

  router.post("/login", (req, res) => {
    if (Date.now() < lockedUntil) {
      res.status(429).json({ error: "Too many attempts. Try again in a minute." });
      return;
    }
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!passwordMatches(password)) {
      failures += 1;
      if (failures >= 8) {
        failures = 0;
        lockedUntil = Date.now() + 60_000;
      }
      res.status(401).json({ error: "Incorrect password." });
      return;
    }
    failures = 0;
    const token = randomBytes(32).toString("hex");
    sessions.set(token, Date.now() + SESSION_TTL_MS);
    res.json({ token });
  });

  router.get("/check", requireAuth, (_req, res) => {
    res.json({ ok: true });
  });

  return router;
}
