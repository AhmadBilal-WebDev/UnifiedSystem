import React, { useMemo, useState } from "react";
import { useApp } from "../contexts/AppContext";
import { fmt, LiveDot, Modal } from "../components/ui";
import { CITIES, POS_SYSTEMS } from "../data/mockData";

const branchKey = (b) => String(b?.id || b?._id || "");

const orderBranchId = (o) => {
  if (!o?.branchId) return "";
  if (typeof o.branchId === "object") {
    return String(o.branchId._id || o.branchId.id || "");
  }
  return String(o.branchId);
};

const CITY_OPTIONS = [
  ...new Set([
    ...CITIES,
    "Okara",
    "Pattoki",
    "Kasur",
    "Sahiwal",
    "Gujranwala",
  ]),
];

export default function Branches() {
  const {
    updateBranch,
    getClientBranches,
    addBranchArea,
    removeBranchArea,
    addToast,
    activeBranchId,
    orderList,
    userList,
    navigateTo,
    setActiveBranchId,
  } = useApp();

  const allBranches = getClientBranches();
  const branches = useMemo(() => {
    if (!activeBranchId) return allBranches;
    return allBranches.filter(
      (b) => branchKey(b) === String(activeBranchId),
    );
  }, [allBranches, activeBranchId]);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editBranch, setEditBranch] = useState(null);
  const [form, setForm] = useState({});
  const [newArea, setNewArea] = useState({});
  const [posBusy, setPosBusy] = useState(null);

  const statsByBranch = useMemo(() => {
    const map = {};
    for (const b of allBranches) {
      const bid = branchKey(b);
      const orders = orderList.filter(
        (o) =>
          orderBranchId(o) === bid && o.status !== "cancelled",
      );
      const revenue = orders.reduce(
        (s, o) => s + Number(o.total || 0),
        0,
      );
      const rated = orders.filter((o) => Number(o.rating) > 0);
      const avgRating = rated.length
        ? rated.reduce((s, o) => s + Number(o.rating), 0) / rated.length
        : Number(b.rating) > 0
          ? Number(b.rating)
          : null;

      const staffCount = (userList || []).filter((u) => {
        const ids = (u.branchIds || []).map(String);
        return (
          ids.includes(bid) ||
          String(u.branchId || "") === bid
        );
      }).length;

      map[bid] = {
        revenue: revenue || Number(b.totalRevenue) || 0,
        orders: orders.length || Number(b.totalOrders) || 0,
        rating: avgRating,
        staff: staffCount > 0 ? staffCount : null,
      };
    }
    return map;
  }, [allBranches, orderList, userList]);

  const topRev = Math.max(
    ...branches.map((b) => statsByBranch[branchKey(b)]?.revenue || 0),
    1,
  );

  const totalRevenue = branches.reduce(
    (s, b) => s + (statsByBranch[branchKey(b)]?.revenue || 0),
    0,
  );

  const openEdit = (b) => {
    setEditBranch(b);
    setForm({
      name: b.name || "",
      address: b.address || "",
      city: b.city || "",
      phone: b.phone || "",
      openTime: b.openTime || "09:00",
      closeTime: b.closeTime || "22:00",
      tables: b.tables || 20,
      status: b.status || "open",
      posEnabled: Boolean(b.posEnabled),
      posSystem: b.posSystem || "None",
    });
    setShowEditModal(true);
  };

  const handleSave = async () => {
    if (!editBranch) return;
    await updateBranch(editBranch.id || editBranch._id, {
      ...form,
      tables: parseInt(form.tables, 10) || 0,
      posEnabled: Boolean(form.posEnabled),
      posSystem: form.posEnabled ? form.posSystem || "None" : "None",
    });
    setShowEditModal(false);
  };

  const toggleStatus = (b) =>
    updateBranch(b.id || b._id, {
      status: b.status === "open" ? "closed" : "open",
    });

  const togglePos = async (b) => {
    const id = b.id || b._id;
    setPosBusy(id);
    try {
      const enabling = !b.posEnabled;
      await updateBranch(id, {
        posEnabled: enabling,
        posSystem: enabling
          ? b.posSystem && b.posSystem !== "None"
            ? b.posSystem
            : "FoodPOS Pro"
          : "None",
        ...(enabling ? { posLastSync: new Date().toISOString() } : {}),
      });
      addToast(
        enabling
          ? `POS connected for ${b.city || b.name}`
          : `POS disconnected for ${b.city || b.name}`,
        enabling ? "success" : "info",
      );
    } finally {
      setPosBusy(null);
    }
  };

  const handleAddArea = (branch) => {
    const id = branch.id || branch._id;
    const area = (newArea[id] || "").trim();
    if (!area) return;
    addBranchArea(id, area);
    setNewArea((prev) => ({ ...prev, [id]: "" }));
  };

  const openAnalytics = (b) => {
    setActiveBranchId(b.id || b._id);
    navigateTo("analytics");
  };

  const formatSync = (d) => {
    if (!d) return "Never synced";
    const t = new Date(d);
    if (Number.isNaN(t.getTime())) return "Never synced";
    return `Last sync ${t.toLocaleString("en", {
      dateStyle: "short",
      timeStyle: "short",
    })}`;
  };

  return (
    <div className="page-content">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <h2
            style={{
              fontFamily: "'Plus Jakarta Sans',sans-serif",
              fontWeight: 800,
              fontSize: 18,
            }}
          >
            Branches
          </h2>
          <p style={{ fontSize: 12, color: "var(--text-m)", marginTop: 2 }}>
            {activeBranchId
              ? `Showing 1 selected branch`
              : `${branches.filter((b) => b.status === "open").length} open · ${branches.filter((b) => b.posEnabled).length} POS · ${branches.length} total`}
          </p>
        </div>
      </div>

      <div className="grid-4">
        {[
          { l: "Total Branches", v: branches.length, color: "var(--text)" },
          {
            l: "Open Now",
            v: branches.filter((b) => b.status === "open").length,
            color: "var(--green)",
          },
          {
            l: "POS Connected",
            v: branches.filter((b) => b.posEnabled).length,
            color: "var(--blue)",
          },
          {
            l: "Total Revenue",
            v: fmt(totalRevenue),
            color: "var(--accent)",
          },
        ].map((s) => (
          <div key={s.l} className="card" style={{ padding: "14px 16px" }}>
            <div
              style={{
                fontSize: 20,
                fontWeight: 900,
                color: s.color,
                fontFamily: "'Plus Jakarta Sans',sans-serif",
              }}
            >
              {s.v}
            </div>
            <div
              style={{
                fontSize: 11,
                color: "var(--text-m)",
                marginTop: 2,
                fontWeight: 600,
              }}
            >
              {s.l}
            </div>
          </div>
        ))}
      </div>

      {branches.length === 0 ? (
        <div
          className="card"
          style={{
            textAlign: "center",
            padding: "48px 20px",
            color: "var(--text-m)",
          }}
        >
          No branch found for this selection.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {branches.map((b, i) => {
            const id = branchKey(b);
            const st = statsByBranch[id] || {
              revenue: 0,
              orders: 0,
              rating: null,
              staff: null,
            };
            const metrics = [
              { l: "Revenue", v: fmt(st.revenue) },
              { l: "Orders", v: Number(st.orders).toLocaleString() },
              st.rating != null
                ? { l: "Rating", v: `${Number(st.rating).toFixed(1)}★` }
                : null,
              st.staff != null ? { l: "Staff", v: st.staff } : null,
              { l: "Tables", v: b.tables ?? 0 },
              {
                l: "Hours",
                v: `${b.openTime || "09:00"}–${b.closeTime || "23:00"}`,
              },
            ].filter(Boolean);

            return (
              <div
                key={id}
                className="card fade-up"
                style={{ animationDelay: `${i * 50}ms` }}
              >
                <div className="grid-branch-row">
                  <div
                    style={{
                      display: "flex",
                      gap: 16,
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        background:
                          b.status === "open"
                            ? "var(--green-soft)"
                            : "var(--elevated)",
                        borderRadius: 12,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 16,
                        border: `1px solid ${
                          b.status === "open"
                            ? "rgba(16,217,126,.44)"
                            : "var(--border)"
                        }`,
                        fontWeight: 800,
                        color: "var(--text-m)",
                        flexShrink: 0,
                      }}
                    >
                      {(b.city || b.name || "BR").slice(0, 2).toUpperCase()}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          flexWrap: "wrap",
                        }}
                      >
                        <div
                          style={{
                            fontFamily: "'Plus Jakarta Sans',sans-serif",
                            fontWeight: 800,
                            fontSize: 16,
                          }}
                        >
                          {b.city || "Branch"}
                        </div>
                        <span
                          className={`badge badge-${
                            b.status === "open"
                              ? "green"
                              : b.status === "maintenance"
                                ? "yellow"
                                : "red"
                          }`}
                        >
                          {b.status === "open" && (
                            <LiveDot color="var(--green)" size={6} />
                          )}{" "}
                          {b.status}
                        </span>
                        {b.posEnabled ? (
                          <span className="badge badge-blue">POS Connected</span>
                        ) : (
                          <span className="badge badge-gray">POS Off</span>
                        )}
                      </div>

                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--text-m)",
                          marginTop: 3,
                        }}
                      >
                        {[b.name, b.address].filter(Boolean).join(" · ")}
                      </div>
                      {b.phone && (
                        <div style={{ fontSize: 12, color: "var(--text-m)" }}>
                          {b.phone}
                        </div>
                      )}
                      {b.posEnabled && (
                        <div
                          style={{
                            fontSize: 11,
                            color: "var(--blue)",
                            marginTop: 2,
                          }}
                        >
                          {b.posSystem || "POS"} · {formatSync(b.posLastSync)}
                        </div>
                      )}

                      <div className="branch-metrics">
                        {metrics.map((m) => (
                          <div key={m.l}>
                            <div
                              style={{
                                fontSize: 9,
                                color: "var(--text-m)",
                                textTransform: "uppercase",
                                letterSpacing: ".05em",
                                fontWeight: 700,
                              }}
                            >
                              {m.l}
                            </div>
                            <div
                              style={{
                                fontWeight: 800,
                                fontSize: 13,
                                marginTop: 2,
                              }}
                            >
                              {m.v}
                            </div>
                          </div>
                        ))}
                      </div>

                      {st.revenue > 0 && (
                        <div style={{ marginTop: 10 }}>
                          <div
                            style={{
                              fontSize: 10,
                              color: "var(--text-m)",
                              marginBottom: 4,
                            }}
                          >
                            Revenue share
                          </div>
                          <div className="progress" style={{ width: "min(200px, 100%)" }}>
                            <div
                              className="progress-fill"
                              style={{
                                width: `${Math.round(
                                  (st.revenue / topRev) * 100,
                                )}%`,
                                background:
                                  "linear-gradient(90deg,var(--accent),var(--accent-h))",
                              }}
                            />
                          </div>
                        </div>
                      )}

                      <div style={{ marginTop: 12 }}>
                        <div
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: "var(--text-m)",
                            textTransform: "uppercase",
                            letterSpacing: ".05em",
                            marginBottom: 6,
                          }}
                        >
                          Delivery Areas / Towns
                        </div>
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 6,
                            marginBottom: 8,
                          }}
                        >
                          {(b.areas || []).length === 0 && (
                            <span
                              style={{ fontSize: 11, color: "var(--text-m)" }}
                            >
                              No areas added yet
                            </span>
                          )}
                          {(b.areas || []).map((area) => (
                            <span
                              key={area}
                              className="badge badge-blue"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                              }}
                            >
                              {area}
                              <button
                                type="button"
                                onClick={() => removeBranchArea(id, area)}
                                style={{
                                  background: "none",
                                  border: "none",
                                  color: "inherit",
                                  cursor: "pointer",
                                  fontSize: 12,
                                  lineHeight: 1,
                                }}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                        <div
                          style={{
                            display: "flex",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <input
                            className="input"
                            style={{ flex: "1 1 160px", fontSize: 12 }}
                            placeholder="Add town or area (e.g. Model Town)"
                            value={newArea[id] || ""}
                            onChange={(e) =>
                              setNewArea((prev) => ({
                                ...prev,
                                [id]: e.target.value,
                              }))
                            }
                            onKeyDown={(e) =>
                              e.key === "Enter" && handleAddArea(b)
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-ghost"
                            style={{ fontSize: 11 }}
                            onClick={() => handleAddArea(b)}
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="branch-actions">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ fontSize: 11 }}
                      onClick={() => openEdit(b)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleStatus(b)}
                      className={`btn btn-${b.status === "open" ? "danger" : "ghost"}`}
                      style={{ fontSize: 11 }}
                    >
                      {b.status === "open" ? "Close" : "Open"}
                    </button>
                    <button
                      type="button"
                      className={`btn ${b.posEnabled ? "btn-primary" : "btn-ghost"}`}
                      style={{ fontSize: 11 }}
                      disabled={posBusy === id}
                      onClick={() => togglePos(b)}
                    >
                      {posBusy === id
                        ? "Saving…"
                        : b.posEnabled
                          ? "Disconnect POS"
                          : "Connect POS"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ fontSize: 11 }}
                      onClick={() => openAnalytics(b)}
                    >
                      Analytics
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showEditModal && editBranch && (
        <Modal
          title={`Edit — ${editBranch.city || editBranch.name}`}
          onClose={() => setShowEditModal(false)}
          maxWidth={560}
        >
          <div className="grid-form-2">
            <div className="span-full">
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-m)",
                  marginBottom: 5,
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                Branch Label / Name
              </div>
              <input
                className="input"
                value={form.name || ""}
                onChange={(e) =>
                  setForm((f) => ({ ...f, name: e.target.value }))
                }
              />
            </div>
            <div className="span-full">
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-m)",
                  marginBottom: 5,
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                Address
              </div>
              <input
                className="input"
                value={form.address || ""}
                onChange={(e) =>
                  setForm((f) => ({ ...f, address: e.target.value }))
                }
              />
            </div>
            <div>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-m)",
                  marginBottom: 5,
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                City
              </div>
              <input
                className="input"
                list="branch-city-list"
                value={form.city || ""}
                onChange={(e) =>
                  setForm((f) => ({ ...f, city: e.target.value }))
                }
                placeholder="Okara"
              />
              <datalist id="branch-city-list">
                {CITY_OPTIONS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-m)",
                  marginBottom: 5,
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                Phone
              </div>
              <input
                className="input"
                value={form.phone || ""}
                onChange={(e) =>
                  setForm((f) => ({ ...f, phone: e.target.value }))
                }
                placeholder="+92-..."
              />
            </div>
            <div>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-m)",
                  marginBottom: 5,
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                Status
              </div>
              <select
                className="input"
                value={form.status || "open"}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value }))
                }
              >
                <option value="open">Open</option>
                <option value="closed">Closed</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
            <div>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-m)",
                  marginBottom: 5,
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                Tables
              </div>
              <input
                className="input"
                type="number"
                value={form.tables ?? 20}
                onChange={(e) =>
                  setForm((f) => ({ ...f, tables: e.target.value }))
                }
              />
            </div>
            <div>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-m)",
                  marginBottom: 5,
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                Open Time
              </div>
              <input
                className="input"
                type="time"
                value={form.openTime || "09:00"}
                onChange={(e) =>
                  setForm((f) => ({ ...f, openTime: e.target.value }))
                }
              />
            </div>
            <div>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-m)",
                  marginBottom: 5,
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                Close Time
              </div>
              <input
                className="input"
                type="time"
                value={form.closeTime || "22:00"}
                onChange={(e) =>
                  setForm((f) => ({ ...f, closeTime: e.target.value }))
                }
              />
            </div>
            <div>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  color: "var(--text-m)",
                  marginBottom: 5,
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                }}
              >
                POS System
              </div>
              <select
                className="input"
                value={form.posSystem || "None"}
                onChange={(e) =>
                  setForm((f) => ({ ...f, posSystem: e.target.value }))
                }
                disabled={!form.posEnabled}
              >
                {POS_SYSTEMS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div
              className="span-full"
              style={{ display: "flex", alignItems: "center", gap: 10 }}
            >
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={Boolean(form.posEnabled)}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      posEnabled: e.target.checked,
                      posSystem:
                        e.target.checked &&
                        (!f.posSystem || f.posSystem === "None")
                          ? "FoodPOS Pro"
                          : f.posSystem,
                    }))
                  }
                />
                <span className="toggle-slider" />
              </label>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>
                  POS Integration Enabled
                </div>
                <div style={{ fontSize: 11, color: "var(--text-m)" }}>
                  Allow this branch to sync orders with POS terminal
                </div>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 18, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1, justifyContent: "center", minWidth: 140 }}
              onClick={handleSave}
            >
              Save Changes
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setShowEditModal(false)}
            >
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
