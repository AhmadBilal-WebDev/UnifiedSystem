import React, { useEffect, useMemo, useState } from "react";
import { useApp } from "../contexts/AppContext";
import { SectionHeader } from "../components/ui";
import { ROLE_LABELS, CURRENCIES, TAX_TYPES, POS_SYSTEMS } from "../data/mockData";
import api from "../services/api";

const branchKey = (b) => String(b?.id || b?._id || "");
const branchLabel = (b) => (b ? b.city || b.name || "Branch" : "—");

const NAV = [
  { id: "profile", label: "Profile" },
  { id: "restaurant", label: "Restaurant" },
  { id: "pos", label: "POS" },
  { id: "delivery", label: "Delivery Zones" },
  { id: "appearance", label: "Appearance" },
  { id: "security", label: "Security" },
];

const fieldLabel = {
  fontSize: 10,
  fontWeight: 700,
  color: "var(--text-m)",
  marginBottom: 5,
  textTransform: "uppercase",
  letterSpacing: ".06em",
};

export default function Settings() {
  const {
    currentUser,
    updateStaff,
    updateBranch,
    addToast,
    toggleTheme,
    theme,
    getAccessibleBranches,
    activeBranchId,
    setActiveBranchId,
    addBranchArea,
    removeBranchArea,
  } = useApp();

  const branches = getAccessibleBranches();
  const [section, setSection] = useState("profile");
  const [saving, setSaving] = useState(false);

  // Profile
  const [profile, setProfile] = useState({
    name: "",
    email: "",
    phone: "",
  });

  // Restaurant
  const [restaurant, setRestaurant] = useState(null);
  const [restForm, setRestForm] = useState({
    name: "",
    cuisine: "",
    contactNumber: "",
    color: "#e8521a",
    currency: "PKR",
    taxRate: "16",
    taxType: "Exclusive",
  });
  const [restLoading, setRestLoading] = useState(false);

  // Delivery
  const [deliveryBranchId, setDeliveryBranchId] = useState("");
  const [newAreaName, setNewAreaName] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("");
  const [minOrderAmt, setMinOrderAmt] = useState("");

  // Security
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });

  useEffect(() => {
    if (!currentUser) return;
    setProfile({
      name: currentUser.name || "",
      email: currentUser.email || "",
      phone: currentUser.phone || "",
    });
  }, [currentUser]);

  useEffect(() => {
    const bid = activeBranchId || branchKey(branches[0]) || "";
    setDeliveryBranchId((prev) => prev || bid);
  }, [activeBranchId, branches]);

  const deliveryBranch = useMemo(
    () => branches.find((b) => branchKey(b) === String(deliveryBranchId)),
    [branches, deliveryBranchId],
  );

  useEffect(() => {
    if (!deliveryBranch) return;
    setDeliveryFee(String(deliveryBranch.deliveryFee ?? 0));
    setMinOrderAmt(String(deliveryBranch.minOrderAmt ?? 0));
  }, [deliveryBranch]);

  useEffect(() => {
    if (section !== "restaurant" || !currentUser?.restaurantId) return;
    let cancelled = false;
    setRestLoading(true);
    api.restaurant
      .getMine()
      .then((res) => {
        if (cancelled) return;
        const r = res.data;
        setRestaurant(r);
        setRestForm({
          name: r?.name || "",
          cuisine: r?.cuisine || "",
          contactNumber: r?.contactNumber || "",
          color: r?.color || "#e8521a",
          currency: r?.settings?.currency || "PKR",
          taxRate: String(r?.settings?.taxRate ?? 16),
          taxType: r?.settings?.taxType || "Exclusive",
        });
      })
      .catch((e) => {
        if (!cancelled) addToast(e.message || "Failed to load restaurant", "error");
      })
      .finally(() => {
        if (!cancelled) setRestLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [section, currentUser?.restaurantId, addToast]);

  const saveProfile = async () => {
    if (!currentUser?.id) return;
    if (!profile.name.trim() || !profile.email.trim()) {
      addToast("Name and email are required", "error");
      return;
    }
    setSaving(true);
    try {
      await updateStaff(currentUser.id, {
        name: profile.name.trim(),
        email: profile.email.trim().toLowerCase(),
        phone: profile.phone.trim(),
      });
    } catch {
      /* toasted */
    } finally {
      setSaving(false);
    }
  };

  const saveRestaurant = async () => {
    setSaving(true);
    try {
      const res = await api.restaurant.update({
        name: restForm.name.trim(),
        cuisine: restForm.cuisine.trim(),
        contactNumber: restForm.contactNumber.trim(),
        color: restForm.color,
        settings: {
          currency: restForm.currency,
          taxRate: Number(restForm.taxRate) || 0,
          taxType: restForm.taxType,
        },
      });
      setRestaurant(res.data);
      addToast(res.message || "Restaurant settings saved!", "success");
    } catch (e) {
      addToast(e.message || "Save failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleBranchPos = async (b) => {
    const id = branchKey(b);
    setSaving(true);
    try {
      const enabling = !b.posEnabled;
      await updateBranch(id, {
        posEnabled: enabling,
        posSystem: enabling
          ? b.posSystem && b.posSystem !== "None"
            ? b.posSystem
            : "FoodPOS Pro"
          : "None",
      });
    } finally {
      setSaving(false);
    }
  };

  const saveBranchPosSystem = async (b, posSystem) => {
    const id = branchKey(b);
    await updateBranch(id, {
      posSystem,
      posEnabled: posSystem !== "None",
    });
  };

  const saveDeliverySettings = async () => {
    if (!deliveryBranch) return;
    setSaving(true);
    try {
      await updateBranch(branchKey(deliveryBranch), {
        deliveryFee: Number(deliveryFee) || 0,
        minOrderAmt: Number(minOrderAmt) || 0,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddArea = () => {
    if (!deliveryBranch || !newAreaName.trim()) return;
    addBranchArea(branchKey(deliveryBranch), newAreaName.trim());
    setNewAreaName("");
  };

  const changePassword = async () => {
    if (!pw.current || !pw.next) {
      addToast("Enter current and new password", "error");
      return;
    }
    if (pw.next.length < 6) {
      addToast("New password must be at least 6 characters", "error");
      return;
    }
    if (pw.next !== pw.confirm) {
      addToast("New passwords do not match", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await api.auth.changePassword(pw.current, pw.next);
      addToast(res.message || "Password updated!", "success");
      setPw({ current: "", next: "", confirm: "" });
    } catch (e) {
      addToast(e.message || "Password change failed", "error");
    } finally {
      setSaving(false);
    }
  };

  const isOwner =
    currentUser?.role === "client_admin" ||
    currentUser?.role === "CLIENT_ADMIN" ||
    currentUser?.role === "superadmin";

  return (
    <div className="page-content page-content--row settings-layout">
      <div className="settings-nav">
        <div
          style={{
            fontFamily: "'Plus Jakarta Sans',sans-serif",
            fontWeight: 800,
            fontSize: 14,
            marginBottom: 12,
          }}
        >
          Settings
        </div>
        {NAV.filter((n) => (n.id === "restaurant" ? isOwner : true)).map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => setSection(n.id)}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "9px 12px",
              borderRadius: "var(--r)",
              marginBottom: 2,
              fontSize: 12,
              fontWeight: section === n.id ? 700 : 500,
              background: section === n.id ? "var(--accent-soft)" : "none",
              color: section === n.id ? "var(--accent)" : "var(--text-s)",
              border: `1px solid ${
                section === n.id ? "rgba(232,82,26,.35)" : "transparent"
              }`,
              transition: ".15s",
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            {n.label}
          </button>
        ))}
      </div>

      <div className="settings-body">
        {section === "profile" && (
          <div className="card">
            <SectionHeader
              title="Profile"
              sub="Your account details used for login and staff identity"
            />
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
              {[
                ["Full Name", "name", "text"],
                ["Email", "email", "email"],
                ["Phone", "phone", "tel"],
              ].map(([l, k, t]) => (
                <div key={k} style={{ flex: "1 1 200px" }}>
                  <div style={fieldLabel}>{l}</div>
                  <input
                    className="input"
                    type={t}
                    value={profile[k] || ""}
                    onChange={(e) =>
                      setProfile((p) => ({ ...p, [k]: e.target.value }))
                    }
                  />
                </div>
              ))}
              <div style={{ flex: "1 1 200px" }}>
                <div style={fieldLabel}>Role</div>
                <div
                  style={{
                    padding: "8px 12px",
                    background: "var(--elevated)",
                    borderRadius: "var(--r)",
                    fontSize: 12,
                    color: "var(--text-s)",
                  }}
                >
                  {ROLE_LABELS[currentUser?.role] || currentUser?.role || "—"}
                </div>
              </div>
            </div>
            <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={saveProfile}
              >
                {saving ? "Saving…" : "Save Profile"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() =>
                  setProfile({
                    name: currentUser?.name || "",
                    email: currentUser?.email || "",
                    phone: currentUser?.phone || "",
                  })
                }
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {section === "restaurant" && (
          <div className="card">
            <SectionHeader
              title="Restaurant"
              sub="Branding, contact, currency and tax for your business"
            />
            {restLoading ? (
              <div style={{ padding: 24, color: "var(--text-m)", fontSize: 13 }}>
                Loading…
              </div>
            ) : (
              <>
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
                  <div style={{ flex: "1 1 200px" }}>
                    <div style={fieldLabel}>Restaurant Name</div>
                    <input
                      className="input"
                      value={restForm.name}
                      onChange={(e) =>
                        setRestForm((f) => ({ ...f, name: e.target.value }))
                      }
                    />
                  </div>
                  <div style={{ flex: "1 1 200px" }}>
                    <div style={fieldLabel}>Cuisine</div>
                    <input
                      className="input"
                      value={restForm.cuisine}
                      onChange={(e) =>
                        setRestForm((f) => ({ ...f, cuisine: e.target.value }))
                      }
                      placeholder="e.g. Fast Food"
                    />
                  </div>
                  <div style={{ flex: "1 1 200px" }}>
                    <div style={fieldLabel}>Contact Number</div>
                    <input
                      className="input"
                      value={restForm.contactNumber}
                      onChange={(e) =>
                        setRestForm((f) => ({
                          ...f,
                          contactNumber: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div style={{ flex: "1 1 200px" }}>
                    <div style={fieldLabel}>Brand Color</div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input
                        type="color"
                        value={restForm.color}
                        onChange={(e) =>
                          setRestForm((f) => ({ ...f, color: e.target.value }))
                        }
                        style={{
                          width: 42,
                          height: 36,
                          border: "1px solid var(--border)",
                          borderRadius: 8,
                          background: "transparent",
                          cursor: "pointer",
                        }}
                      />
                      <input
                        className="input"
                        value={restForm.color}
                        onChange={(e) =>
                          setRestForm((f) => ({ ...f, color: e.target.value }))
                        }
                        style={{ flex: 1 }}
                      />
                    </div>
                  </div>
                  <div style={{ flex: "1 1 140px" }}>
                    <div style={fieldLabel}>Tax Rate (%)</div>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      max="100"
                      value={restForm.taxRate}
                      onChange={(e) =>
                        setRestForm((f) => ({ ...f, taxRate: e.target.value }))
                      }
                    />
                  </div>
                  <div style={{ flex: "1 1 140px" }}>
                    <div style={fieldLabel}>Tax Type</div>
                    <select
                      className="input"
                      value={restForm.taxType}
                      onChange={(e) =>
                        setRestForm((f) => ({ ...f, taxType: e.target.value }))
                      }
                    >
                      {TAX_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ flex: "1 1 140px" }}>
                    <div style={fieldLabel}>Currency</div>
                    <select
                      className="input"
                      value={restForm.currency}
                      onChange={(e) =>
                        setRestForm((f) => ({ ...f, currency: e.target.value }))
                      }
                    >
                      {CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {restaurant?.frontendUrl && (
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--text-m)",
                      marginBottom: 12,
                    }}
                  >
                    Customer site: {restaurant.frontendUrl}
                  </div>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={saveRestaurant}
                >
                  {saving ? "Saving…" : "Save Restaurant Settings"}
                </button>
              </>
            )}
          </div>
        )}

        {section === "pos" && (
          <div className="card">
            <SectionHeader
              title="POS Integration"
              sub="Enable POS sync per branch — saved to your branches"
            />
            {branches.length === 0 ? (
              <div style={{ fontSize: 12, color: "var(--text-m)" }}>
                No branches found.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {branches.map((b) => {
                  const id = branchKey(b);
                  return (
                    <div
                      key={id}
                      style={{
                        padding: "12px 14px",
                        background: "var(--elevated)",
                        borderRadius: "var(--r)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 12,
                          flexWrap: "wrap",
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13 }}>
                            {branchLabel(b)}
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: "var(--text-m)",
                              marginTop: 2,
                            }}
                          >
                            {b.name}
                            {b.posEnabled
                              ? ` · ${b.posSystem || "POS"}`
                              : " · POS off"}
                          </div>
                        </div>
                        <label className="toggle">
                          <input
                            type="checkbox"
                            checked={Boolean(b.posEnabled)}
                            disabled={saving}
                            onChange={() => toggleBranchPos(b)}
                          />
                          <span className="toggle-slider" />
                        </label>
                      </div>
                      {b.posEnabled && (
                        <div style={{ marginTop: 10, maxWidth: 280 }}>
                          <div style={fieldLabel}>POS System</div>
                          <select
                            className="input"
                            value={b.posSystem || "None"}
                            onChange={(e) =>
                              saveBranchPosSystem(b, e.target.value)
                            }
                          >
                            {POS_SYSTEMS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {section === "delivery" && (
          <div className="card">
            <SectionHeader
              title="Delivery Zones"
              sub="Towns/areas, fee and minimum order for each branch"
            />
            <div style={{ marginBottom: 14, maxWidth: 280 }}>
              <div style={fieldLabel}>Branch</div>
              <select
                className="input"
                value={deliveryBranchId}
                onChange={(e) => {
                  setDeliveryBranchId(e.target.value);
                  setActiveBranchId(e.target.value || null);
                }}
              >
                {branches.map((b) => (
                  <option key={branchKey(b)} value={branchKey(b)}>
                    {branchLabel(b)}
                  </option>
                ))}
              </select>
            </div>

            {!deliveryBranch ? (
              <div style={{ fontSize: 12, color: "var(--text-m)" }}>
                No branch selected. Add a branch first.
              </div>
            ) : (
              <>
                <div
                  className="grid-form-2"
                  style={{ marginBottom: 16, maxWidth: 480 }}
                >
                  <div>
                    <div style={fieldLabel}>Delivery Fee (PKR)</div>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      value={deliveryFee}
                      onChange={(e) => setDeliveryFee(e.target.value)}
                    />
                  </div>
                  <div>
                    <div style={fieldLabel}>Min Order (PKR)</div>
                    <input
                      className="input"
                      type="number"
                      min="0"
                      value={minOrderAmt}
                      onChange={(e) => setMinOrderAmt(e.target.value)}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ marginBottom: 18 }}
                  disabled={saving}
                  onClick={saveDeliverySettings}
                >
                  Save Fee & Min Order
                </button>

                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: "var(--text-m)",
                    textTransform: "uppercase",
                    letterSpacing: ".05em",
                    marginBottom: 8,
                  }}
                >
                  Areas / Towns
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {(deliveryBranch.areas || []).map((area) => (
                    <div
                      key={area}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "12px 14px",
                        background: "var(--elevated)",
                        borderRadius: "var(--r)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <div style={{ flex: 1, fontWeight: 700, fontSize: 13 }}>
                        {area}
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ fontSize: 11 }}
                        onClick={() =>
                          removeBranchArea(branchKey(deliveryBranch), area)
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  {(deliveryBranch.areas || []).length === 0 && (
                    <div
                      style={{
                        fontSize: 12,
                        color: "var(--text-m)",
                        padding: 12,
                        background: "var(--elevated)",
                        borderRadius: "var(--r)",
                      }}
                    >
                      No delivery areas yet.
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
                  <input
                    className="input"
                    style={{ flex: "1 1 180px" }}
                    placeholder="Add town or area"
                    value={newAreaName}
                    onChange={(e) => setNewAreaName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleAddArea()}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleAddArea}
                  >
                    Add Area
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {section === "appearance" && (
          <div className="card">
            <SectionHeader
              title="Appearance"
              sub="Dashboard theme for this device"
            />
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>
                  {theme === "dark" ? "Dark Mode" : "Light Mode"}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-m)", marginTop: 2 }}>
                  Applies to your browser only
                </div>
              </div>
              <button type="button" className="btn btn-ghost" onClick={toggleTheme}>
                Switch to {theme === "dark" ? "Light" : "Dark"}
              </button>
            </div>
          </div>
        )}

        {section === "security" && (
          <div className="card">
            <SectionHeader
              title="Security"
              sub="Change the password for your login"
            />
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", maxWidth: 520 }}>
              <div style={{ flex: "1 1 100%" }}>
                <div style={fieldLabel}>Current Password</div>
                <input
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={pw.current}
                  onChange={(e) =>
                    setPw((p) => ({ ...p, current: e.target.value }))
                  }
                />
              </div>
              <div style={{ flex: "1 1 200px" }}>
                <div style={fieldLabel}>New Password</div>
                <input
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={pw.next}
                  onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))}
                />
              </div>
              <div style={{ flex: "1 1 200px" }}>
                <div style={fieldLabel}>Confirm New Password</div>
                <input
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={pw.confirm}
                  onChange={(e) =>
                    setPw((p) => ({ ...p, confirm: e.target.value }))
                  }
                />
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: 16 }}
              disabled={saving}
              onClick={changePassword}
            >
              {saving ? "Updating…" : "Update Password"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
