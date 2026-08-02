import Restaurant from "../Models/Restaurant.js";

export const normalizeUrl = (url) =>
  String(url || "")
    .toLowerCase()
    .replace(/^(https?:\/\/)?(www\.)?/, "")
    .replace(/\/$/, "")
    .trim();

/** Host only (strips protocol, www, path) for multi-tenant domain matching. */
const toHost = (url) => {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return new URL(withProto).host.toLowerCase().replace(/^www\./, "");
  } catch {
    return normalizeUrl(raw).split("/")[0].replace(/^www\./, "") || "";
  }
};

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
    const n = toHost(u);
    if (n && !candidates.includes(n)) candidates.push(n);
  };

  push(domainOrUrl);

  const primary = toHost(domainOrUrl);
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
          `^(https?:\\/\\/)?(www\\.)?${escapeRegex(cleanUrl)}(\\/.*)?$`,
          "i",
        ),
      },
      status: "active",
    }).lean();
    if (restaurant) return restaurant;
  }

  // Fallback: scan active restaurants and compare normalized hosts
  // (handles odd stored formats that regex might miss)
  if (primary && !isLocalHost(primary)) {
    const all = await Restaurant.find({
      status: "active",
      frontendUrl: { $nin: [null, ""] },
    })
      .select("frontendUrl name status")
      .lean();
    const match = all.find((r) => toHost(r.frontendUrl) === primary);
    if (match) {
      return Restaurant.findById(match._id).lean();
    }
  }

  // Dev convenience: one active restaurant in DB
  if (isLocalHost(primary)) {
    const all = await Restaurant.find({ status: "active" }).lean();
    if (all.length === 1) return all[0];
  }

  return null;
};
