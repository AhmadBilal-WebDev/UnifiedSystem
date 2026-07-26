import React, { useState, useMemo, useEffect, useCallback } from "react";
import { useApp } from "../contexts/AppContext";
import { fmt, SectionHeader, Modal } from "../components/ui";
import { POS_SYSTEMS, PAYMENT_LABELS } from "../data/mockData";
import { getApiBase } from "../../lib/apiBase";

const bid = (b) => String(b?.id || b?._id || "");
const oid = (o) => {
  const raw = o?.branchId;
  if (!raw) return "";
  if (typeof raw === "object") return String(raw._id || raw.id || "");
  return String(raw);
};

const getTimeSince = (date) => {
  if (!date) return "Never";
  const mins = Math.round((Date.now() - new Date(date)) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
  return `${Math.floor(mins / 1440)}d ago`;
};

const getSyncStatusColor = (lastSync) => {
  if (!lastSync) return "var(--red)";
  const mins = (Date.now() - new Date(lastSync)) / 60000;
  if (mins < 5) return "var(--green)";
  if (mins < 30) return "var(--yellow)";
  return "var(--red)";
};

const emptySync = {
  branchId: "",
  customerName: "Walk-in Customer",
  tableNo: "",
  paymentMethod: "pos_cash",
  productId: "",
  qty: 1,
};

export default function POSIntegration() {
  const {
    branchList,
    getClientBranches,
    orderList,
    getClientProducts,
    getPOSTransactions,
    fetchPOSTransactions,
    syncPOSOrder,
    updatePOSSettings,
    fetchBranches,
    fetchOrders,
    addToast,
    activeBranchId,
  } = useApp();

  const branches = getClientBranches();
  const products = getClientProducts().filter((p) => p.status !== "inactive" && p.available !== false);
  const posBranches = branches.filter((b) => b.posEnabled);

  const [selectedBranch, setSelectedBranch] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [showSyncModal, setShowSyncModal] = useState(false);
  const [syncForm, setSyncForm] = useState(emptySync);
  const [syncItems, setSyncItems] = useState([]);

  const [showConfigModal, setShowConfigModal] = useState(false);
  const [configBranch, setConfigBranch] = useState(null);

  // Follow topbar branch filter
  useEffect(() => {
    setSelectedBranch(activeBranchId || null);
  }, [activeBranchId]);

  const loadPos = useCallback(async () => {
    setLoading(true);
    try {
      await fetchPOSTransactions(selectedBranch || undefined);
    } finally {
      setLoading(false);
    }
  }, [fetchPOSTransactions, selectedBranch]);

  useEffect(() => {
    loadPos();
  }, [loadPos]);

  const posTrans = useMemo(
    () => getPOSTransactions(selectedBranch || null),
    [getPOSTransactions, selectedBranch],
  );

  const posOrders = useMemo(() => {
    return orderList
      .filter((o) => {
        if (o.source !== "pos") return false;
        if (selectedBranch && oid(o) !== String(selectedBranch)) return false;
        return true;
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [orderList, selectedBranch]);

  const todayStr = new Date().toDateString();
  const todayPOS = posOrders.filter(
    (o) => new Date(o.createdAt).toDateString() === todayStr,
  );
  const todayRevenue = todayPOS.reduce((s, o) => s + (o.total || 0), 0);
  const avgOrderValue =
    posTrans.length > 0
      ? Math.round(posTrans.reduce((s, t) => s + (t.total || 0), 0) / posTrans.length)
      : 0;

  const branchName = (id) => {
    const b = branchList.find((x) => bid(x) === String(id));
    if (b) return b.city || b.name;
    return "—";
  };

  const refreshAll = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        fetchPOSTransactions(selectedBranch || undefined),
        fetchBranches(),
        fetchOrders(),
      ]);
      addToast("POS data refreshed", "success");
    } catch {
      addToast("Refresh failed", "error");
    } finally {
      setRefreshing(false);
    }
  };

  const connectPos = async (b) => {
    const id = bid(b);
    setBusyId(id);
    try {
      await updatePOSSettings(id, {
        posEnabled: true,
        posSystem:
          b.posSystem && b.posSystem !== "None" ? b.posSystem : "FoodPOS Pro",
      });
      await fetchBranches();
    } finally {
      setBusyId(null);
    }
  };

  const disconnectPos = async (b) => {
    const id = bid(b);
    setBusyId(id);
    try {
      await updatePOSSettings(id, { posEnabled: false, posSystem: "None" });
      await fetchBranches();
      if (selectedBranch === id) setSelectedBranch(null);
    } finally {
      setBusyId(null);
    }
  };

  const openConfig = (b) => {
    setConfigBranch({
      ...b,
      id: bid(b),
      posEnabled: Boolean(b.posEnabled),
      posSystem: b.posSystem || "None",
    });
    setShowConfigModal(true);
  };

  const handleConfigSave = async () => {
    if (!configBranch) return;
    setSavingConfig(true);
    try {
      const enabling = Boolean(configBranch.posEnabled);
      await updatePOSSettings(configBranch.id, {
        posEnabled: enabling,
        posSystem: enabling
          ? configBranch.posSystem && configBranch.posSystem !== "None"
            ? configBranch.posSystem
            : "FoodPOS Pro"
          : "None",
      });
      await fetchBranches();
      setShowConfigModal(false);
    } catch {
      /* toast already shown */
    } finally {
      setSavingConfig(false);
    }
  };

  const openSyncModal = () => {
    const defaultBranch =
      selectedBranch ||
      activeBranchId ||
      (posBranches[0] ? bid(posBranches[0]) : "");
    setSyncForm({ ...emptySync, branchId: defaultBranch || "" });
    setSyncItems([]);
    setShowSyncModal(true);
  };

  const addSyncItem = () => {
    const p = products.find((x) => String(x.id || x._id) === String(syncForm.productId));
    if (!p) {
      addToast("Select a product", "warning");
      return;
    }
    const qty = Math.max(1, parseInt(syncForm.qty, 10) || 1);
    const price = Number(p.price) || 0;
    setSyncItems((prev) => [
      ...prev,
      {
        productId: p.id || p._id,
        name: p.name,
        price,
        qty,
        total: price * qty,
        image: p.image || "",
      },
    ]);
    setSyncForm((f) => ({ ...f, productId: "", qty: 1 }));
  };

  const removeSyncItem = (idx) => {
    setSyncItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const syncTotals = useMemo(() => {
    const subtotal = syncItems.reduce((s, i) => s + (i.total || 0), 0);
    const tax = Math.round(subtotal * 0.16);
    return { subtotal, tax, total: subtotal + tax };
  }, [syncItems]);

  const handleSyncOrder = async () => {
    if (!syncForm.branchId) {
      addToast("Select a branch", "warning");
      return;
    }
    if (!syncItems.length) {
      addToast("Add at least one product", "warning");
      return;
    }
    const branch = branches.find((b) => bid(b) === String(syncForm.branchId));
    if (!branch?.posEnabled) {
      addToast("Enable POS on this branch first", "warning");
      return;
    }
    setSyncing(true);
    try {
      await syncPOSOrder(syncForm.branchId, {
        customerName: syncForm.customerName || "Walk-in Customer",
        tableNo: syncForm.tableNo ? parseInt(syncForm.tableNo, 10) : null,
        paymentMethod: syncForm.paymentMethod,
        items: syncItems,
        subtotal: syncTotals.subtotal,
        tax: syncTotals.tax,
        total: syncTotals.total,
      });
      await Promise.all([
        fetchPOSTransactions(selectedBranch || undefined),
        fetchBranches(),
      ]);
      setShowSyncModal(false);
      setSyncItems([]);
      setActiveTab("transactions");
    } catch {
      /* toast already shown */
    } finally {
      setSyncing(false);
    }
  };

  const visibleBranches = activeBranchId
    ? branches.filter((b) => bid(b) === String(activeBranchId))
    : branches;

  const apiBase = getApiBase();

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
            POS Integration
          </h2>
          <p style={{ fontSize: 12, color: "var(--text-m)", marginTop: 2 }}>
            {posBranches.length} branch{posBranches.length === 1 ? "" : "es"}{" "}
            connected · Live API sync
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            className="btn btn-ghost"
            onClick={openSyncModal}
            disabled={!posBranches.length}
          >
            + Manual Sync
          </button>
          <button
            className="btn btn-primary"
            onClick={refreshAll}
            disabled={refreshing || loading}
          >
            {refreshing ? "Refreshing..." : "Refresh POS Data"}
          </button>
        </div>
      </div>

      {/* Branch cards */}
      <div className="grid-auto">
        {visibleBranches.length === 0 ? (
          <div className="card" style={{ padding: 24, textAlign: "center", color: "var(--text-m)" }}>
            No branches found. Add a branch first.
          </div>
        ) : (
          visibleBranches.map((b) => {
            const id = bid(b);
            const selected = selectedBranch === id;
            return (
              <div
                key={id}
                onClick={() => setSelectedBranch(b.posEnabled ? id : selectedBranch)}
                className="card fade-up"
                style={{
                  cursor: b.posEnabled ? "pointer" : "default",
                  border: selected
                    ? "1px solid var(--accent)"
                    : "1px solid var(--border)",
                  opacity: b.posEnabled ? 1 : 0.75,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 12,
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {b.city || b.name}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-m)" }}>
                      {b.name}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {b.posEnabled ? (
                      <span
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 5,
                          fontSize: 11,
                          color: getSyncStatusColor(b.posLastSync),
                        }}
                      >
                        <span
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: "50%",
                            background: getSyncStatusColor(b.posLastSync),
                          }}
                        />
                        Connected
                      </span>
                    ) : (
                      <span className="badge badge-gray">No POS</span>
                    )}
                    <button
                      className="btn btn-ghost"
                      style={{ fontSize: 10, padding: "2px 8px" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        openConfig(b);
                      }}
                    >
                      Config
                    </button>
                  </div>
                </div>
                {b.posEnabled ? (
                  <>
                    <div style={{ fontSize: 11, color: "var(--text-m)", marginBottom: 8 }}>
                      {b.posSystem || "POS"}
                    </div>
                    <div className="grid-form-2" style={{ gap: 8 }}>
                      {[
                        { l: "Last Sync", v: getTimeSince(b.posLastSync) },
                        { l: "System", v: b.posSystem || "—" },
                      ].map((m) => (
                        <div
                          key={m.l}
                          style={{
                            background: "var(--elevated)",
                            borderRadius: "var(--r)",
                            padding: "8px 10px",
                          }}
                        >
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
                          <div style={{ fontWeight: 700, fontSize: 12, marginTop: 2 }}>
                            {m.v}
                          </div>
                        </div>
                      ))}
                    </div>
                    <button
                      className="btn btn-ghost"
                      style={{ marginTop: 10, width: "100%", justifyContent: "center", fontSize: 11 }}
                      disabled={busyId === id}
                      onClick={(e) => {
                        e.stopPropagation();
                        disconnectPos(b);
                      }}
                    >
                      {busyId === id ? "..." : "Disconnect POS"}
                    </button>
                  </>
                ) : (
                  <div>
                    <div style={{ fontSize: 12, color: "var(--text-m)", marginBottom: 10 }}>
                      Connect this branch to sync POS sales into the dashboard.
                    </div>
                    <button
                      className="btn btn-primary"
                      style={{ width: "100%", justifyContent: "center", fontSize: 12 }}
                      disabled={busyId === id}
                      onClick={(e) => {
                        e.stopPropagation();
                        connectPos(b);
                      }}
                    >
                      {busyId === id ? "Connecting..." : "Connect POS"}
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Stats */}
      <div className="grid-4">
        {[
          {
            l: "Today POS Orders",
            v: loading ? "…" : todayPOS.length,
            color: "var(--accent)",
            sub: "From POS terminals",
          },
          {
            l: "Today POS Revenue",
            v: loading ? "…" : fmt(todayRevenue),
            color: "var(--green)",
            sub: "Synced to dashboard",
          },
          {
            l: "Total POS Transactions",
            v: loading ? "…" : posTrans.length,
            color: "var(--blue)",
            sub: selectedBranch ? "Selected branch" : "All branches",
          },
          {
            l: "Average Order Value",
            v: loading ? "…" : fmt(avgOrderValue),
            color: "var(--accent)",
            sub: "Per POS transaction",
          },
        ].map((s) => (
          <div key={s.l} className="card" style={{ padding: "14px 16px" }}>
            <div
              style={{
                fontSize: 22,
                fontWeight: 900,
                color: s.color,
                fontFamily: "'Plus Jakarta Sans',sans-serif",
              }}
            >
              {s.v}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, marginTop: 2 }}>{s.l}</div>
            <div style={{ fontSize: 10, color: "var(--text-m)", marginTop: 2 }}>
              {s.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div
        style={{
          display: "flex",
          gap: 6,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        {["overview", "transactions", "orders"].map((t) => (
          <button
            key={t}
            className={`tab ${activeTab === t ? "active" : ""}`}
            onClick={() => setActiveTab(t)}
            style={{ textTransform: "capitalize" }}
          >
            {t}
          </button>
        ))}
        {!activeBranchId && (
          <select
            className="input"
            style={{
              marginLeft: "auto",
              width: "auto",
              minWidth: 140,
              padding: "4px 10px",
              fontSize: 12,
            }}
            value={selectedBranch || ""}
            onChange={(e) => setSelectedBranch(e.target.value || null)}
          >
            <option value="">All Branches</option>
            {branches.map((b) => (
              <option key={bid(b)} value={bid(b)}>
                {b.city || b.name}
                {b.posEnabled ? "" : " (POS off)"}
              </option>
            ))}
          </select>
        )}
      </div>

      {activeTab === "overview" && (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)" }}>
            <SectionHeader
              title="POS Branch Overview"
              sub="Live status from your branches API"
            />
          </div>

          {/* Desktop table */}
          <div className="hide-mobile" style={{ overflowX: "auto" }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Branch</th>
                  <th>POS System</th>
                  <th>Status</th>
                  <th>Last Sync</th>
                  <th>Today Orders</th>
                  <th>Today Revenue</th>
                  <th>Avg Order</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleBranches.map((b) => {
                  const id = bid(b);
                  const bOrders = posOrders.filter(
                    (o) =>
                      oid(o) === id &&
                      new Date(o.createdAt).toDateString() === todayStr,
                  );
                  const bRev = bOrders.reduce((s, o) => s + (o.total || 0), 0);
                  const bAvg =
                    bOrders.length > 0 ? Math.round(bRev / bOrders.length) : 0;
                  const statusColor = b.posEnabled
                    ? getSyncStatusColor(b.posLastSync)
                    : "var(--text-m)";
                  return (
                    <tr key={id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{b.city || b.name}</div>
                        <div style={{ fontSize: 10, color: "var(--text-m)" }}>
                          {b.name}
                        </div>
                      </td>
                      <td>
                        <span style={{ fontSize: 12 }}>
                          {b.posEnabled ? b.posSystem : "—"}
                        </span>
                      </td>
                      <td>
                        {b.posEnabled ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              fontSize: 11,
                              color: statusColor,
                            }}
                          >
                            <span
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: "50%",
                                background: statusColor,
                              }}
                            />{" "}
                            Connected
                          </span>
                        ) : (
                          <span className="badge badge-gray">Not Connected</span>
                        )}
                      </td>
                      <td style={{ fontSize: 12, color: "var(--text-m)" }}>
                        {getTimeSince(b.posLastSync)}
                      </td>
                      <td style={{ fontWeight: 700 }}>{bOrders.length}</td>
                      <td
                        style={{
                          fontFamily: "'JetBrains Mono',monospace",
                          fontWeight: 700,
                          fontSize: 12,
                        }}
                      >
                        {fmt(bRev)}
                      </td>
                      <td
                        style={{
                          fontFamily: "'JetBrains Mono',monospace",
                          fontSize: 12,
                        }}
                      >
                        {bAvg > 0 ? fmt(bAvg) : "—"}
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                          {b.posEnabled ? (
                            <button
                              className="btn btn-ghost"
                              style={{ fontSize: 11, padding: "3px 8px" }}
                              disabled={busyId === id}
                              onClick={() => disconnectPos(b)}
                            >
                              Disconnect
                            </button>
                          ) : (
                            <button
                              className="btn btn-primary"
                              style={{ fontSize: 11, padding: "3px 8px" }}
                              disabled={busyId === id}
                              onClick={() => connectPos(b)}
                            >
                              Connect
                            </button>
                          )}
                          <button
                            className="btn btn-ghost"
                            style={{ fontSize: 11, padding: "3px 8px" }}
                            onClick={() => openConfig(b)}
                          >
                            Config
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="show-mobile-only" style={{ flexDirection: "column", gap: 0, display: "none" }}>
            {visibleBranches.map((b) => {
              const id = bid(b);
              const bOrders = posOrders.filter(
                (o) =>
                  oid(o) === id &&
                  new Date(o.createdAt).toDateString() === todayStr,
              );
              const bRev = bOrders.reduce((s, o) => s + (o.total || 0), 0);
              return (
                <div
                  key={id}
                  style={{
                    padding: "14px 16px",
                    borderBottom: "1px solid var(--border)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      marginBottom: 8,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700 }}>{b.city || b.name}</div>
                      <div style={{ fontSize: 11, color: "var(--text-m)" }}>
                        {b.posEnabled ? b.posSystem : "POS off"} ·{" "}
                        {getTimeSince(b.posLastSync)}
                      </div>
                    </div>
                    {b.posEnabled ? (
                      <span className="badge badge-green">Connected</span>
                    ) : (
                      <span className="badge badge-gray">Off</span>
                    )}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: 16,
                      fontSize: 12,
                      marginBottom: 10,
                    }}
                  >
                    <span>
                      <strong>{bOrders.length}</strong> orders
                    </span>
                    <span>
                      <strong>{fmt(bRev)}</strong> today
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {b.posEnabled ? (
                      <button
                        className="btn btn-ghost"
                        style={{ fontSize: 11, flex: 1, justifyContent: "center" }}
                        onClick={() => disconnectPos(b)}
                      >
                        Disconnect
                      </button>
                    ) : (
                      <button
                        className="btn btn-primary"
                        style={{ fontSize: 11, flex: 1, justifyContent: "center" }}
                        onClick={() => connectPos(b)}
                      >
                        Connect
                      </button>
                    )}
                    <button
                      className="btn btn-ghost"
                      style={{ fontSize: 11 }}
                      onClick={() => openConfig(b)}
                    >
                      Config
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeTab === "transactions" && (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)" }}>
            <SectionHeader
              title="POS Transactions"
              sub={`${posTrans.length} synced from API`}
            />
          </div>
          {loading ? (
            <div style={{ padding: 40, textAlign: "center", color: "var(--text-m)" }}>
              Loading transactions...
            </div>
          ) : posTrans.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: "var(--text-m)" }}>
              No POS transactions yet. Connect a branch and sync an order.
            </div>
          ) : (
            <>
              <div className="hide-mobile" style={{ overflowX: "auto" }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Branch</th>
                      <th>Table</th>
                      <th>Payment</th>
                      <th>Total</th>
                      <th>Time</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {posTrans.slice(0, 50).map((t) => (
                      <tr key={t.id || t._id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {t.customerName || "Walk-in Customer"}
                          </div>
                          <div style={{ fontSize: 10, color: "var(--text-m)" }}>
                            {(t.items || []).length} item(s)
                          </div>
                        </td>
                        <td style={{ fontSize: 12 }}>
                          {t.branchId?.name ||
                            t.branchId?.city ||
                            branchName(oid(t))}
                        </td>
                        <td>{t.tableNo ? `T-${t.tableNo}` : "—"}</td>
                        <td>
                          <span className="badge badge-gray">
                            {PAYMENT_LABELS[t.paymentMethod] || t.paymentMethod}
                          </span>
                        </td>
                        <td
                          style={{
                            fontFamily: "'JetBrains Mono',monospace",
                            fontWeight: 700,
                            fontSize: 12,
                          }}
                        >
                          {fmt(t.total)}
                        </td>
                        <td style={{ fontSize: 11, color: "var(--text-m)" }}>
                          {new Date(t.createdAt).toLocaleString()}
                        </td>
                        <td>
                          <span
                            className={`badge badge-${
                              t.status === "delivered" ? "green" : "yellow"
                            }`}
                            style={{ textTransform: "capitalize" }}
                          >
                            {t.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="show-mobile-only" style={{ flexDirection: "column", display: "none" }}>
                {posTrans.slice(0, 30).map((t) => (
                  <div
                    key={t.id || t._id}
                    style={{
                      padding: "14px 16px",
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <div style={{ fontWeight: 600 }}>
                        {t.customerName || "Walk-in"}
                      </div>
                      <div
                        style={{
                          fontFamily: "'JetBrains Mono',monospace",
                          fontWeight: 700,
                          fontSize: 12,
                        }}
                      >
                        {fmt(t.total)}
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-m)", marginTop: 4 }}>
                      {t.branchId?.name || branchName(oid(t))} ·{" "}
                      {PAYMENT_LABELS[t.paymentMethod] || t.paymentMethod} ·{" "}
                      {new Date(t.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === "orders" && (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border)" }}>
            <SectionHeader
              title="POS-Sourced Orders"
              sub="Orders with source = pos"
            />
          </div>
          {posOrders.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: "var(--text-m)" }}>
              No POS orders in the current order list.
            </div>
          ) : (
            <>
              <div className="hide-mobile" style={{ overflowX: "auto" }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Branch</th>
                      <th>Table</th>
                      <th>Items</th>
                      <th>Total</th>
                      <th>Status</th>
                      <th>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {posOrders.slice(0, 50).map((o) => (
                      <tr key={o.id || o._id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {o.customerName || "Walk-in Customer"}
                          </div>
                        </td>
                        <td style={{ fontSize: 12 }}>{branchName(oid(o))}</td>
                        <td>{o.tableNo ? `T-${o.tableNo}` : "—"}</td>
                        <td>{o.items?.length || 0}</td>
                        <td
                          style={{
                            fontFamily: "'JetBrains Mono',monospace",
                            fontWeight: 700,
                            fontSize: 12,
                          }}
                        >
                          {fmt(o.total)}
                        </td>
                        <td>
                          <span
                            className={`badge badge-${
                              o.status === "delivered"
                                ? "green"
                                : o.status === "confirmed"
                                  ? "blue"
                                  : "yellow"
                            }`}
                            style={{ textTransform: "capitalize" }}
                          >
                            {o.status}
                          </span>
                        </td>
                        <td style={{ fontSize: 11, color: "var(--text-m)" }}>
                          {new Date(o.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="show-mobile-only" style={{ flexDirection: "column", display: "none" }}>
                {posOrders.slice(0, 30).map((o) => (
                  <div
                    key={o.id || o._id}
                    style={{
                      padding: "14px 16px",
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <div style={{ fontWeight: 600 }}>
                        {o.customerName || "Walk-in"}
                      </div>
                      <span
                        className={`badge badge-${
                          o.status === "delivered" ? "green" : "yellow"
                        }`}
                      >
                        {o.status}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-m)", marginTop: 4 }}>
                      {branchName(oid(o))} · {o.items?.length || 0} items ·{" "}
                      {fmt(o.total)}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Manual Sync Modal */}
      {showSyncModal && (
        <Modal
          title="Manual POS Order Sync"
          onClose={() => !syncing && setShowSyncModal(false)}
          maxWidth={520}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div>
              <div style={labelStyle}>Branch</div>
              <select
                className="input"
                value={syncForm.branchId}
                onChange={(e) =>
                  setSyncForm((f) => ({ ...f, branchId: e.target.value }))
                }
              >
                <option value="">Select POS branch</option>
                {posBranches.map((b) => (
                  <option key={bid(b)} value={bid(b)}>
                    {b.city || b.name} — {b.posSystem}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div style={labelStyle}>Customer Name</div>
              <input
                className="input"
                value={syncForm.customerName}
                onChange={(e) =>
                  setSyncForm((f) => ({ ...f, customerName: e.target.value }))
                }
                placeholder="Walk-in Customer"
              />
            </div>
            <div className="grid-form-2">
              <div>
                <div style={labelStyle}>Table Number</div>
                <input
                  className="input"
                  type="number"
                  value={syncForm.tableNo}
                  onChange={(e) =>
                    setSyncForm((f) => ({ ...f, tableNo: e.target.value }))
                  }
                  placeholder="e.g. 5"
                />
              </div>
              <div>
                <div style={labelStyle}>Payment Method</div>
                <select
                  className="input"
                  value={syncForm.paymentMethod}
                  onChange={(e) =>
                    setSyncForm((f) => ({ ...f, paymentMethod: e.target.value }))
                  }
                >
                  <option value="pos_cash">POS Cash</option>
                  <option value="card">Card</option>
                  <option value="jazzcash">JazzCash</option>
                  <option value="easypaisa">Easypaisa</option>
                </select>
              </div>
            </div>

            <div>
              <div style={labelStyle}>Add Products</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <select
                  className="input"
                  style={{ flex: 1, minWidth: 140 }}
                  value={syncForm.productId}
                  onChange={(e) =>
                    setSyncForm((f) => ({ ...f, productId: e.target.value }))
                  }
                >
                  <option value="">Select product</option>
                  {products.map((p) => (
                    <option key={p.id || p._id} value={p.id || p._id}>
                      {p.name} — {fmt(p.price)}
                    </option>
                  ))}
                </select>
                <input
                  className="input"
                  type="number"
                  min={1}
                  value={syncForm.qty}
                  onChange={(e) =>
                    setSyncForm((f) => ({ ...f, qty: e.target.value }))
                  }
                  style={{ width: 72 }}
                />
                <button className="btn btn-ghost" type="button" onClick={addSyncItem}>
                  Add
                </button>
              </div>
              {!products.length && (
                <div style={{ fontSize: 11, color: "var(--yellow)", marginTop: 6 }}>
                  No products loaded for this view. Check Products page / branch filter.
                </div>
              )}
            </div>

            {syncItems.length > 0 && (
              <div
                style={{
                  background: "var(--elevated)",
                  borderRadius: "var(--r)",
                  padding: "10px 12px",
                }}
              >
                {syncItems.map((item, idx) => (
                  <div
                    key={`${item.productId}-${idx}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "6px 0",
                      borderBottom:
                        idx < syncItems.length - 1
                          ? "1px solid var(--border)"
                          : "none",
                      fontSize: 12,
                    }}
                  >
                    <span>
                      {item.name} × {item.qty}
                    </span>
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong>{fmt(item.total)}</strong>
                      <button
                        className="btn btn-ghost"
                        style={{ fontSize: 10, padding: "2px 6px" }}
                        onClick={() => removeSyncItem(idx)}
                      >
                        Remove
                      </button>
                    </span>
                  </div>
                ))}
                <div
                  style={{
                    marginTop: 10,
                    fontSize: 12,
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>Subtotal</span>
                    <span>{fmt(syncTotals.subtotal)}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>Tax (16%)</span>
                    <span>{fmt(syncTotals.tax)}</span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontWeight: 800,
                    }}
                  >
                    <span>Total</span>
                    <span>{fmt(syncTotals.total)}</span>
                  </div>
                </div>
              </div>
            )}

            <div
              style={{
                background: "var(--elevated)",
                borderRadius: "var(--r)",
                padding: "12px 14px",
                fontSize: 12,
                color: "var(--text-m)",
                overflowWrap: "anywhere",
                wordBreak: "break-word",
              }}
            >
              Creates a real POS order via{" "}
              <code style={{ fontSize: 11 }}>{apiBase}/api/admin/pos/sync</code>
            </div>

            <div className="modal-actions">
              <button
                className="btn btn-primary"
                onClick={handleSyncOrder}
                disabled={syncing}
              >
                {syncing ? "Syncing..." : "Sync Order"}
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => setShowSyncModal(false)}
                disabled={syncing}
              >
                Cancel
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Config Modal */}
      {showConfigModal && configBranch && (
        <Modal
          title={`POS Config — ${configBranch.city || configBranch.name}`}
          onClose={() => !savingConfig && setShowConfigModal(false)}
          maxWidth={480}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "12px 0",
                borderBottom: "1px solid var(--border)",
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>
                  Enable POS Integration
                </div>
                <div style={{ fontSize: 11, color: "var(--text-m)", marginTop: 2 }}>
                  Saved to branch via POS settings API
                </div>
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={Boolean(configBranch.posEnabled)}
                  onChange={(e) =>
                    setConfigBranch((c) => ({
                      ...c,
                      posEnabled: e.target.checked,
                      posSystem:
                        e.target.checked &&
                        (!c.posSystem || c.posSystem === "None")
                          ? "FoodPOS Pro"
                          : c.posSystem,
                    }))
                  }
                />
                <span className="toggle-slider" />
              </label>
            </div>

            {configBranch.posEnabled && (
              <>
                <div>
                  <div style={labelStyle}>POS System</div>
                  <select
                    className="input"
                    value={configBranch.posSystem || "FoodPOS Pro"}
                    onChange={(e) =>
                      setConfigBranch((c) => ({
                        ...c,
                        posSystem: e.target.value,
                      }))
                    }
                  >
                    {POS_SYSTEMS.filter((s) => s !== "None").map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  style={{
                    background: "var(--elevated)",
                    borderRadius: "var(--r)",
                    padding: "12px 14px",
                    minWidth: 0,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
                    Integration details
                  </div>
                  {[
                    { l: "Branch ID", v: configBranch.id },
                    {
                      l: "Sync endpoint",
                      v: `${apiBase}/api/admin/pos/sync`,
                    },
                    {
                      l: "Last sync",
                      v: configBranch.posLastSync
                        ? new Date(configBranch.posLastSync).toLocaleString()
                        : "Never",
                    },
                  ].map((f) => (
                    <div key={f.l} style={{ marginBottom: 10, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 10,
                          color: "var(--text-m)",
                          fontWeight: 700,
                          marginBottom: 3,
                        }}
                      >
                        {f.l}
                      </div>
                      <div className="modal-copy-row">
                        <div className="modal-copy-value">{f.v}</div>
                        <button
                          className="btn btn-ghost"
                          style={{ fontSize: 10, padding: "4px 8px", flexShrink: 0 }}
                          onClick={() => {
                            navigator.clipboard.writeText(String(f.v));
                            addToast("Copied!", "success");
                          }}
                        >
                          Copy
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            <div className="modal-actions">
              <button
                className="btn btn-primary"
                onClick={handleConfigSave}
                disabled={savingConfig}
              >
                {savingConfig ? "Saving..." : "Save Configuration"}
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => setShowConfigModal(false)}
                disabled={savingConfig}
              >
                Cancel
              </button>
            </div>
          </div>
        </Modal>
      )}

      <style>{`
        @media (max-width: 768px) {
          .show-mobile-only { display: flex !important; }
          .hide-mobile { display: none !important; }
        }
      `}</style>
    </div>
  );
}

const labelStyle = {
  fontSize: 10,
  fontWeight: 700,
  color: "var(--text-m)",
  marginBottom: 5,
  textTransform: "uppercase",
  letterSpacing: ".06em",
};
