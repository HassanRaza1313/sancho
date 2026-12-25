import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.ts";
import { devices, hashToken, sessions } from "./store.ts";

// The __Host- prefix makes browsers refuse the cookie unless it is Secure, host-only and on path /.
const COOKIE = config.production ? "__Host-sancho" : "sancho";
const MONTH_SECONDS = 30 * 24 * 3600;

const IMAGE_HOSTS = [
  "https://images.unsplash.com",
  "https://images.pexels.com",
  "https://*.googleusercontent.com",
  "https://*.gstatic.com",
  "https://serpapi.com",
];

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  });
  if (config.production) {
    // Development keeps the defaults: Vite's live reload needs inline scripts.
    res.set({
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "Content-Security-Policy": [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "font-src 'self'",
        `img-src 'self' data: ${IMAGE_HOSTS.join(" ")}`,
        "media-src https://videos.pexels.com",
        "connect-src 'self'",
        "frame-ancestors 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "object-src 'none'",
      ].join("; "),
    });
  }
  next();
}

/** Blocks cross-site writes: they must be JSON and come from our own origin. */
export function sameOriginWrites(req: Request, res: Response, next: NextFunction) {
  if (req.method === "GET" || req.method === "HEAD") return next();
  const origin = req.get("origin");
  const expected = config.PUBLIC_ORIGIN ?? `${req.protocol}://${req.get("host")}`;
  if (origin && origin !== expected) return void res.status(403).json({ error: "That request came from another site." });
  if (req.method !== "DELETE" && !req.is("application/json")) return void res.status(415).json({ error: "Please send JSON." });
  next();
}

function readCookie(req: Request) {
  for (const part of (req.get("cookie") ?? "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === COOKIE) return value.join("=");
  }
}

/**
 * The traveller's private, sign-up-free identity: a random token in an HttpOnly cookie
 * that page scripts can't read. Returns the stored session id (the token's hash), or null.
 */
export function sessionOf(req: Request, res: Response, create: boolean): string | null {
  const token = readCookie(req);
  if (token && /^[\w-]{43}$/.test(token)) {
    const device = hashToken(token);
    const id = devices.owner(device) ?? device;
    if (sessions.exists(id)) {
      sessions.touch(id);
      return id;
    }
  }
  if (!create) return null;
  const id = newDevice(res);
  sessions.save(id, { turns: [], rounds: 0 });
  return id;
}

/** Gives this browser a fresh private cookie and returns the id it is stored under. */
export function newDevice(res: Response) {
  const fresh = randomBytes(32).toString("base64url");
  res.append("Set-Cookie", `${COOKIE}=${fresh}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MONTH_SECONDS}${config.production ? "; Secure" : ""}`);
  return hashToken(fresh);
}

/** Compares hashes, so the time taken says nothing about how much of the token was right. */
export function isOperator(req: Request) {
  if (!config.ADMIN_TOKEN) return false;
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(req.get("authorization") ?? ""), digest(`Bearer ${config.ADMIN_TOKEN}`));
}

export function clearSession(res: Response) {
  res.append("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${config.production ? "; Secure" : ""}`);
}
