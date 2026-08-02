import Restaurant from "../Models/Restaurant.js";

export const normalizeUrl = (url) =>
  String(url || "")
    .toLowerCase()
    .replace(/^(https?:\/\/)?(www\.)?/, "")
    .replace(/\/$/, "")
    .trim();

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isLocalHost = (clean) =>
  /^localhost(:\d+)?$/i.test(clean) || /^127\.0\.0\.1(:\d+)?$/i.test(clean);

/**
 * Resolve active restaurant for a customer-site origin.
 * Localhost against Atlas often fails because Restaurant.frontendUrl is the
 * production URL (e.g. delightcrust.vercel.app) — so we also try FRONTEND_URL /
 * FRONTEND_URLS from env, then a single-active-restaurant fallback.
 */
export const findRestaurantByDomain = async (domainOrUrl) => {
  const candidates = [];
  const push = (u) => {
    const n = normalizeUrl(u);
    if (n && !candidates.includes(n)) candidates.push(n);
  };

  push(domainOrUrl);

  const primary = normalizeUrl(domainOrUrl);
  if (isLocalHost(primary)) {
    push(process.env.FRONTEND_URL);
    String(process.env.FRONTEND_URLS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach(push);
  }

  for (const cleanUrl of candidates) {
    const restaurant = await Restaurant.findOne({
      frontendUrl: {
        $regex: new RegExp(
          `^(https?:\\/\\/)?(www\\.)?${escapeRegex(cleanUrl)}(\\/)?$`,
          "i",
        ),
      },
      status: "active",
    }).lean();
    if (restaurant) return restaurant;
  }

  // Dev convenience: one active restaurant in DB
  if (isLocalHost(primary)) {
    const all = await Restaurant.find({ status: "active" }).lean();
    if (all.length === 1) return all[0];
  }

  return null;
};
