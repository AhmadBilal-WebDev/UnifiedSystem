import connectDB from "../Config/db.js";
import Restaurant from "../Models/Restaurant.js";
import { normalizeUrl } from "./resolveRestaurant.js";

const CACHE_TTL_MS = 60_000;

let cache = {
  expiresAt: 0,
  /** @type {Set<string>} */
  hosts: new Set(),
};

/** Browser Origin / stored frontendUrl → host:port (no path, no protocol, no www). */
export const toOriginHost = (url) => {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return new URL(withProto).host.toLowerCase().replace(/^www\./, "");
  } catch {
    // Fallback: strip protocol/www/path
    return normalizeUrl(raw).split("/")[0].replace(/^www\./, "") || "";
  }
};

const envHosts = () => {
  const hosts = new Set();
  const push = (u) => {
    const h = toOriginHost(u);
    if (h) hosts.add(h);
  };
  push(process.env.FRONTEND_URL);
  String(process.env.FRONTEND_URLS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach(push);
  return hosts;
};

/**
 * Refresh cached hosts from active restaurant frontendUrls in DB.
 * Failures keep the previous cache (or fall back to env-only).
 */
const refreshDbHosts = async () => {
  const now = Date.now();
  if (now < cache.expiresAt && cache.hosts.size > 0) {
    return cache.hosts;
  }

  try {
    await connectDB();
    const rows = await Restaurant.find({
      status: "active",
      frontendUrl: { $nin: [null, ""] },
    })
      .select("frontendUrl")
      .lean();

    const hosts = envHosts();
    for (const row of rows) {
      const h = toOriginHost(row.frontendUrl);
      if (h) hosts.add(h);
    }

    cache = { expiresAt: now + CACHE_TTL_MS, hosts };
    return hosts;
  } catch (err) {
    console.error("CORS origin cache refresh failed:", err.message);
    if (cache.hosts.size === 0) {
      cache = { expiresAt: now + 5_000, hosts: envHosts() };
    } else {
      cache.expiresAt = now + 5_000;
    }
    return cache.hosts;
  }
};

/**
 * True if browser Origin is env-listed or matches an active restaurant site.
 */
export const isOriginAllowed = async (origin) => {
  if (!origin) return true;

  const host = toOriginHost(origin);
  if (!host) return false;

  if (envHosts().has(host)) return true;

  const hosts = await refreshDbHosts();
  return hosts.has(host);
};

/** Call after creating/updating a restaurant so new sites work immediately. */
export const invalidateCorsOriginCache = () => {
  cache = { expiresAt: 0, hosts: new Set() };
};
