import { MdShoppingBag, MdPerson } from "react-icons/md";
import { FaClipboardList, FaCog } from "react-icons/fa";
import { IoHome } from "react-icons/io5";
import axios from "axios";
import logoImg from "../assets/crust_trust_logo.png";
import { getApiBase } from "../lib/apiBase.js";

export let locationData = {};
export let branchData = {};
/** Full branch contact rows for footer / contact sections (loaded from API) */
export let publicBranches = [];

const API_BASE = getApiBase();

/** "09:00" → "9:00 AM", "15:30" → "3:30 PM" */
export const formatBranchHours = (openTime, closeTime) => {
  const fmt = (raw) => {
    if (!raw) return "";
    const [hStr, mStr = "00"] = String(raw).split(":");
    const h = parseInt(hStr, 10);
    if (Number.isNaN(h)) return raw;
    const period = h >= 12 ? "PM" : "AM";
    const hour = h % 12 || 12;
    return `${hour}:${mStr.padStart(2, "0")} ${period}`;
  };
  const open = fmt(openTime);
  const close = fmt(closeTime);
  if (!open && !close) return "";
  if (open && close) return `${open} - ${close}`;
  return open || close;
};

export const getSelectedBranchFromStorage = () => {
  try {
    const saved = JSON.parse(localStorage.getItem("userLocation") || "{}");
    if (saved.branchId) {
      return publicBranches.find((b) => String(b.id) === String(saved.branchId)) || null;
    }
    if (saved.city) {
      return publicBranches.find((b) => b.city === saved.city) || null;
    }
  } catch {
    /* ignore */
  }
  return null;
};

export const fetchLocationData = async () => {
  try {
    const host = window.location.origin;
    const res = await axios.get(
      `${API_BASE}/user/branches?domain=${encodeURIComponent(host)}`,
    );

    locationData = {};
    branchData = {};
    publicBranches = [];

    const rows = Array.isArray(res.data) ? res.data : res.data?.data || [];

    rows.forEach((item) => {
      if (!item.city) return;
      const city = item.city;
      const areas = Array.isArray(item.areas) ? item.areas : [];

      locationData[city] = Array.from(
        new Set([...(locationData[city] || []), ...areas]),
      );

      branchData[city] = branchData[city] || [];
      branchData[city].push({
        _id: item._id,
        branchName: item.branchName || item.name || item.city,
        areas,
        deliveryFee: Number(item.deliveryFee) || 0,
        minOrderAmt: Number(item.minOrderAmt) || 0,
        deliveryTime: item.deliveryTime || "30-45 min",
      });

      publicBranches.push({
        id: item._id,
        name: item.branchName || item.name || city,
        address: item.address || "",
        city,
        phone: item.phone || "",
        openTime: item.openTime || "",
        closeTime: item.closeTime || "",
        deliveryFee: Number(item.deliveryFee) || 0,
        minOrderAmt: Number(item.minOrderAmt) || 0,
        deliveryTime: item.deliveryTime || "30-45 min",
      });
    });

    publicBranches.sort((a, b) =>
      `${a.city}${a.name}`.localeCompare(`${b.city}${b.name}`),
    );
  } catch (err) {
    console.error("Error fetching locations:", err);
    locationData = {};
    branchData = {};
    publicBranches = [];
  }

  return publicBranches;
};

/** Persist / read live delivery settings for the selected branch */
export const saveBranchDeliveryInfo = (info = {}) => {
  try {
    const prev = JSON.parse(localStorage.getItem("branchDelivery") || "{}");
    const next = {
      ...prev,
      ...info,
      deliveryFee: Number(info.deliveryFee ?? prev.deliveryFee) || 0,
      minOrderAmt: Number(info.minOrderAmt ?? prev.minOrderAmt) || 0,
      deliveryTime: info.deliveryTime || prev.deliveryTime || "30-45 min",
      updatedAt: Date.now(),
    };
    localStorage.setItem("branchDelivery", JSON.stringify(next));
    window.dispatchEvent(new Event("deliveryUpdated"));
    return next;
  } catch {
    return null;
  }
};

/**
 * Live delivery fee for customer checkout.
 * Pick-Up = 0; Delivery = branch fee from admin Settings → Delivery Zones.
 */
export const getDeliveryFee = (orderType) => {
  const type = String(orderType || "").toLowerCase();
  if (type.includes("pick") || type === "takeaway") return 0;

  try {
    const cached = JSON.parse(localStorage.getItem("branchDelivery") || "null");
    if (cached && cached.deliveryFee != null) {
      return Number(cached.deliveryFee) || 0;
    }

    const loc = JSON.parse(localStorage.getItem("userLocation") || "null");
    if (loc?.deliveryFee != null) return Number(loc.deliveryFee) || 0;

    if (loc?.branchId) {
      const fromPublic = publicBranches.find(
        (b) => String(b.id) === String(loc.branchId),
      );
      if (fromPublic) return Number(fromPublic.deliveryFee) || 0;

      for (const city of Object.keys(branchData || {})) {
        const b = (branchData[city] || []).find(
          (x) => String(x._id) === String(loc.branchId),
        );
        if (b) return Number(b.deliveryFee) || 0;
      }
    }

    if (loc?.city && loc?.town) {
      const list = branchData[loc.city] || [];
      const matched =
        list.find((b) => (b.areas || []).includes(loc.town)) || list[0];
      if (matched) return Number(matched.deliveryFee) || 0;
    }
  } catch {
    /* ignore */
  }

  return 0;
};

export const getMinOrderAmt = () => {
  try {
    const cached = JSON.parse(localStorage.getItem("branchDelivery") || "null");
    if (cached && cached.minOrderAmt != null) {
      return Number(cached.minOrderAmt) || 0;
    }
    const loc = JSON.parse(localStorage.getItem("userLocation") || "null");
    if (loc?.minOrderAmt != null) return Number(loc.minOrderAmt) || 0;
  } catch {
    /* ignore */
  }
  return 0;
};

// * logo Img
export const logImg = {
  img: logoImg,
  altName: "DelightCrust Logo",
};

// * resturant name
export const title_name = {
  firstName: "Delight",
  secondName: "Crust",
};

// * background img
export const section_bg_img =
  "https://www.transparenttextures.com/patterns/food.png";

// * add to cart btn
export const cart_btn = {
  text: "Add To Cart",
  style:
    "bg-white text-black font-bold shadow-md cursor-pointer transition-all duration-300 hover:scale-105 hover:shadow-xl hover:bg-gray-50 active:scale-94",
};
// * Delivery Fee (fallback only — prefer getDeliveryFee())

export const DELIVERY_FEE = 0;
export const FREE_DELIVERY_TEXT = "You've got FREE delivery!";
// * Whatapp Number

export const CONTACT_CONFIG = {
  whatsappNumber: "9242111200400",
  whatsappMessage: "Hello, I need some help!",
};

// * Contact — branch rows come from fetchLocationData() → publicBranches

export const contactConfig = {
  legal: {
    email: "legal@delightcrust.com",
    phone: "+92 300 1234567",
    businessHours: "Mon-Fri, 9:00 AM to 6:00 PM.",
  },
};

//* Banner Imgs
export const slides = [
  {
    url: "https://images.unsplash.com/photo-1550547660-d9450f859349?q=80&w=1965&auto=format&fit=crop",
    title: "The OG Burger",
    tag: "Flame Grilled",
    color: "#D44A1C",
  },
  {
    url: "https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=2070&auto=format&fit=crop",
    title: "Cheesy Pizza",
    tag: "Freshly Baked",
    color: "#FFB800",
  },
  {
    url: "https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=2070&auto=format&fit=crop",
    title: "Pure Flavors",
    tag: "Premium Quality",
    color: "#4CAF50",
  },
];

// * Explore The Menu

export const exploreTheMenu = {
  tagText: "Fresh & Tasty",
  titleName: "Explore The Menu",
};
// * User Profile

export const profileMenuConfig = [
  { to: "/", icon: IoHome, label: "Go Home" },

  { to: "/profile", icon: MdPerson, label: "My Profile" },

  { to: "/my-orders", icon: FaClipboardList, label: "My Orders" },
  { to: "/settings", icon: FaCog, label: "My Settings" },
];
// //
