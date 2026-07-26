import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../contexts/AppContext";
import {
  fmt,
  Modal,
  LiveDot,
  orderCustomerName,
  orderSubtitle,
} from "../components/ui";
import { SOURCE_LABELS, PAYMENT_LABELS } from "../data/mockData";
import api from "../services/api";

const branchRef = (value) => {
  if (!value) return "";
  if (typeof value === "object") return String(value._id || value.id || "");
  return String(value);
};

const orderId = (o) => String(o?.id || o?._id || "");

const itemQty = (item) => Number(item?.qty ?? item?.quantity ?? 1);
const itemTotal = (item) =>
  Number(
    item?.total ??
      item?.totalPrice ??
      Number(item?.price || 0) * itemQty(item),
  );

const isPendingCod = (o) => {
  if (!o || o.status === "cancelled" || o.status === "delivered") return false;
  if (["pending_call", "call_done", "no_answer"].includes(o.confirmStatus)) {
    return true;
  }
  // Legacy website COD (no confirmStatus set)
  return (
    o.status === "pending" &&
    o.paymentMethod === "cod" &&
    ["website", "app", "foodpanda", "careem"].includes(o.source) &&
    (o.confirmStatus == null || o.confirmStatus === "")
  );
};

const confirmBadge = (status) => {
  if (status === "pending_call" || !status) return "yellow";
  if (status === "no_answer") return "red";
  if (status === "call_done") return "blue";
  return "blue";
};

export default function CounterPanel() {
  const {
    acceptOrder,
    rejectOrder,
    incrementCallAttempt,
    orderList,
    fetchOrders,
    activeBranchId,
    branchList,
    hasPermission,
    addToast,
  } = useApp();

  const [tab, setTab] = useState("pending");
  const [pendingApi, setPendingApi] = useState([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionId, setActionId] = useState(null);
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const firstLoad = useRef(true);
  const branchIdRef = useRef(activeBranchId);

  const canAccept =
    hasPermission("counter.accept") || hasPermission("orders.accept");
  const canReject =
    hasPermission("counter.reject") || hasPermission("orders.reject");
  const canCall = hasPermission("counter.call_log");

  const loadPending = useCallback(async () => {
    const silent = !firstLoad.current;
    if (silent) setRefreshing(true);
    try {
      const bid = branchIdRef.current;
      const params = bid ? { branchId: bid } : {};
      const res = await api.orders.getCounterPending(params);
      setPendingApi(
        (res.data || []).map((o) => ({ ...o, id: o._id || o.id })),
      );
    } catch (e) {
      console.warn("counter pending:", e.message);
      if (!silent) {
        addToast(e.message || "Failed to load pending COD", "error");
      }
    } finally {
      firstLoad.current = false;
      setInitialLoading(false);
      setRefreshing(false);
    }
  }, [addToast]);

  // Load when branch changes — once, no dependency on unstable fetchOrders
  useEffect(() => {
    branchIdRef.current = activeBranchId;
    firstLoad.current = true;
    setInitialLoading(true);
    loadPending();
    fetchOrders?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-run on branch change
  }, [activeBranchId]);

  // Silent poll every 20s (no full-page loading)
  useEffect(() => {
    const t = setInterval(() => {
      loadPending();
      fetchOrders?.();
    }, 20000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Merge API pending + local orderList (so UI stays correct even if one source lags)
  const pending = useMemo(() => {
    const byId = new Map();
    for (const o of pendingApi) {
      if (isPendingCod(o)) byId.set(orderId(o), o);
    }
    for (const o of orderList) {
      if (!isPendingCod(o)) continue;
      if (activeBranchId && branchRef(o.branchId) !== String(activeBranchId)) {
        continue;
      }
      const id = orderId(o);
      if (!byId.has(id)) byId.set(id, { ...o, id });
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
    );
  }, [pendingApi, orderList, activeBranchId]);

  const todayOrders = useMemo(() => {
    const today = new Date().toDateString();
    return orderList
      .filter((o) => {
        if (activeBranchId && branchRef(o.branchId) !== String(activeBranchId)) {
          return false;
        }
        return new Date(o.createdAt).toDateString() === today;
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [orderList, activeBranchId]);

  const acceptedToday = todayOrders.filter((o) =>
    ["confirmed", "preparing", "ready", "delivered"].includes(o.status),
  );
  const rejectedToday = todayOrders.filter((o) => o.status === "cancelled");
  const todayRevenue = acceptedToday.reduce(
    (s, o) => s + Number(o.total || 0),
    0,
  );

  const branchName = activeBranchId
    ? branchList.find((b) => String(b.id || b._id) === String(activeBranchId))
        ?.name || "Branch"
    : "All Branches";

  const afterAction = async () => {
    await Promise.all([loadPending(), fetchOrders?.()]);
  };

  const onAccept = async (id) => {
    setActionId(id);
    try {
      await acceptOrder(id);
      await afterAction();
    } finally {
      setActionId(null);
    }
  };

  const onCall = async (id) => {
    setActionId(id);
    try {
      await incrementCallAttempt(id);
      await afterAction();
    } finally {
      setActionId(null);
    }
  };

  const onRejectConfirm = async () => {
    if (!rejectModal) return;
    if (!rejectReason.trim()) {
      addToast("Please select a rejection reason", "warning");
      return;
    }
    const id = rejectModal;
    setRejectModal(null);
    setActionId(id);
    try {
      await rejectOrder(id, rejectReason);
      setRejectReason("");
      await afterAction();
    } finally {
      setActionId(null);
    }
  };

  const taxPct = (o) => {
    const sub = Number(o.subtotal || 0);
    const tax = Number(o.tax || 0);
    if (!sub) return 0;
    return Math.round((tax / sub) * 100);
  };

  const onManualRefresh = () => {
    setRefreshing(true);
    loadPending();
    fetchOrders?.();
  };

  return (
    <div className="page-content">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          flexWrap: "wrap",
          justifyContent: "space-between",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <h2
              style={{
                fontFamily: "'Plus Jakarta Sans',sans-serif",
                fontWeight: 800,
                fontSize: 18,
              }}
            >
              Counter Panel
            </h2>
            <LiveDot color="var(--accent)" />
            {refreshing && !initialLoading && (
              <span style={{ fontSize: 11, color: "var(--text-m)" }}>
                Syncing…
              </span>
            )}
          </div>
          <p style={{ fontSize: 12, color: "var(--text-m)", marginTop: 2 }}>
            {branchName} · Confirm incoming COD orders
          </p>
        </div>

        <div
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <button
            type="button"
            className="btn btn-ghost"
            style={{ fontSize: 11, padding: "6px 12px" }}
            onClick={onManualRefresh}
            disabled={initialLoading}
          >
            Refresh
          </button>
          <div
            style={{
              background: "var(--accent-soft)",
              border: "1px solid rgba(232,82,26,.44)",
              borderRadius: 99,
              padding: "4px 14px",
              fontSize: 12,
              fontWeight: 800,
              color: "var(--accent)",
            }}
          >
            {pending.length} COD Pending
          </div>
          <div
            style={{
              background: "var(--green-soft)",
              border: "1px solid rgba(16,217,126,.33)",
              borderRadius: 99,
              padding: "4px 14px",
              fontSize: 12,
              fontWeight: 800,
              color: "var(--green)",
            }}
          >
            {acceptedToday.length} Accepted Today
          </div>
        </div>
      </div>

      <div className="grid-4">
        {[
          { l: "Pending COD", v: pending.length, c: "var(--accent)" },
          { l: "Accepted Today", v: acceptedToday.length, c: "var(--green)" },
          { l: "Rejected Today", v: rejectedToday.length, c: "var(--red)" },
          { l: "Today's Revenue", v: fmt(todayRevenue), c: "var(--blue)" },
        ].map((s) => (
          <div key={s.l} className="card" style={{ padding: "14px 16px" }}>
            <div
              style={{
                fontSize: 20,
                fontWeight: 900,
                color: s.c,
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

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button
          type="button"
          className={`tab ${tab === "pending" ? "active" : ""}`}
          onClick={() => setTab("pending")}
        >
          Pending COD ({pending.length})
        </button>
        <button
          type="button"
          className={`tab ${tab === "today" ? "active" : ""}`}
          onClick={() => setTab("today")}
        >
          All Today ({todayOrders.length})
        </button>
      </div>

      {tab === "pending" && (
        <>
          {initialLoading ? (
            <div
              style={{
                textAlign: "center",
                padding: "60px 24px",
                color: "var(--text-m)",
              }}
            >
              Loading pending COD orders…
            </div>
          ) : pending.length === 0 ? (
            <div style={{ textAlign: "center", padding: "80px 24px" }}>
              <div
                style={{
                  width: 64,
                  height: 64,
                  background: "var(--green-soft)",
                  borderRadius: 16,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  margin: "0 auto 16px",
                }}
              >
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="var(--green)"
                  strokeWidth="2.5"
                >
                  <polyline points="20,6 9,17 4,12" />
                </svg>
              </div>
              <div
                style={{
                  fontFamily: "'Plus Jakarta Sans',sans-serif",
                  fontSize: 18,
                  fontWeight: 800,
                  marginBottom: 8,
                }}
              >
                All Clear
              </div>
              <div style={{ fontSize: 13, color: "var(--text-m)" }}>
                No pending COD orders to confirm right now.
                <br />
                <span style={{ fontSize: 11 }}>
                  Website / App COD orders appear here until accepted or
                  rejected.
                </span>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {pending.map((o, i) => {
                const id = orderId(o);
                const busy = actionId === id;
                return (
                  <div
                    key={id}
                    className="card fade-up"
                    style={{
                      animationDelay: `${i * 40}ms`,
                      borderLeft: "3px solid var(--accent)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 12,
                        marginBottom: 14,
                      }}
                    >
                      <div style={{ minWidth: 0, flex: "1 1 220px" }}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            style={{
                              fontWeight: 800,
                              fontSize: 16,
                              color: "var(--accent)",
                            }}
                          >
                            {orderCustomerName(o)}
                          </span>
                          <span style={{ fontSize: 11, color: "var(--text-m)" }}>
                            {orderSubtitle(o)}
                          </span>
                          <span className="badge badge-orange">
                            {SOURCE_LABELS[o.source] || o.source || "website"}
                          </span>
                          {(o.callAttempts || 0) > 0 && (
                            <span className="badge badge-blue">
                              {o.callAttempts} call
                              {o.callAttempts > 1 ? "s" : ""}
                            </span>
                          )}
                          <span
                            className={`badge badge-${confirmBadge(o.confirmStatus)}`}
                          >
                            {(o.confirmStatus || "pending_call").replace(
                              /_/g,
                              " ",
                            )}
                          </span>
                        </div>
                        <div
                          style={{ fontSize: 15, fontWeight: 700, marginTop: 8 }}
                        >
                          {o.customerName || "Customer"}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: "var(--text-m)",
                            marginTop: 2,
                          }}
                        >
                          {o.customerPhone || "—"}
                        </div>
                        {(o.customerAddress || o.area || o.city) && (
                          <div style={{ fontSize: 12, color: "var(--text-m)" }}>
                            {[o.customerAddress, o.area, o.city]
                              .filter(Boolean)
                              .join(", ")}
                          </div>
                        )}
                        {(o.note ||
                          o.items?.some((it) => it.instructions)) && (
                          <div
                            style={{
                              fontSize: 11,
                              color: "var(--yellow)",
                              background: "var(--yellow-soft)",
                              padding: "5px 10px",
                              borderRadius: "var(--r)",
                              marginTop: 8,
                              display: "inline-block",
                              border: "1px solid rgba(234,179,8,.25)",
                            }}
                          >
                            Note:{" "}
                            {o.note ||
                              o.items
                                .filter((it) => it.instructions)
                                .map(
                                  (it) => `${it.name}: ${it.instructions}`,
                                )
                                .join(" · ")}
                          </div>
                        )}
                      </div>
                      <div style={{ textAlign: "right", flex: "0 0 auto" }}>
                        <div
                          style={{
                            fontFamily: "'Plus Jakarta Sans',sans-serif",
                            fontSize: 24,
                            fontWeight: 900,
                          }}
                        >
                          {fmt(o.total)}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-m)" }}>
                          {PAYMENT_LABELS[o.paymentMethod] ||
                            o.paymentMethod ||
                            "COD"}
                        </div>
                        <div
                          style={{
                            fontSize: 10,
                            color: "var(--text-m)",
                            marginTop: 2,
                          }}
                        >
                          {o.items?.length || 0} item
                          {(o.items?.length || 0) !== 1 ? "s" : ""}
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 4,
                        marginBottom: 14,
                        padding: "10px 12px",
                        background: "var(--elevated)",
                        borderRadius: "var(--r)",
                      }}
                    >
                      {(o.items || []).map((item, j) => (
                        <div
                          key={j}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 12,
                            fontSize: 12,
                          }}
                        >
                          <span style={{ color: "var(--text-s)" }}>
                            {itemQty(item)}x {item.name}
                          </span>
                          <span style={{ fontWeight: 700 }}>
                            {fmt(itemTotal(item))}
                          </span>
                        </div>
                      ))}
                      {Number(o.deliveryFee) > 0 && (
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 12,
                          }}
                        >
                          <span style={{ color: "var(--text-m)" }}>
                            Delivery
                          </span>
                          <span>{fmt(o.deliveryFee)}</span>
                        </div>
                      )}
                      {Number(o.tax) > 0 && (
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 12,
                            paddingTop: 6,
                            borderTop: "1px solid var(--border)",
                            marginTop: 4,
                          }}
                        >
                          <span style={{ color: "var(--text-m)" }}>
                            Tax ({taxPct(o)}%)
                          </span>
                          <span>{fmt(o.tax)}</span>
                        </div>
                      )}
                    </div>

                    <div
                      style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                    >
                      {canAccept && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{
                            flex: "1 1 120px",
                            justifyContent: "center",
                            minWidth: 120,
                          }}
                          disabled={busy}
                          onClick={() => onAccept(id)}
                        >
                          {busy ? "Working…" : "Accept Order"}
                        </button>
                      )}
                      {canCall && (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{
                            flex: "1 1 120px",
                            justifyContent: "center",
                            minWidth: 120,
                          }}
                          disabled={busy}
                          onClick={() => onCall(id)}
                        >
                          Log Call
                          {(o.callAttempts || 0) > 0
                            ? ` (${o.callAttempts}x)`
                            : ""}
                        </button>
                      )}
                      {canReject && (
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{
                            flex: "1 1 120px",
                            justifyContent: "center",
                            minWidth: 120,
                          }}
                          disabled={busy}
                          onClick={() => {
                            setRejectModal(id);
                            setRejectReason("");
                          }}
                        >
                          Reject
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === "today" && (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Source</th>
                  <th>Total</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {todayOrders.map((o) => (
                  <tr key={orderId(o)}>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        {orderCustomerName(o)}
                      </div>
                      <div style={{ fontSize: 10, color: "var(--text-m)" }}>
                        {orderSubtitle(o)}
                      </div>
                    </td>
                    <td>
                      <span style={{ fontSize: 11, color: "var(--text-s)" }}>
                        {SOURCE_LABELS[o.source] || o.source}
                      </span>
                    </td>
                    <td
                      style={{
                        fontFamily: "'JetBrains Mono',monospace",
                        fontWeight: 700,
                        fontSize: 12,
                      }}
                    >
                      {fmt(o.total)}
                    </td>
                    <td style={{ fontSize: 11, color: "var(--text-m)" }}>
                      {PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod}
                    </td>
                    <td>
                      <span
                        className={`badge badge-${
                          o.status === "delivered" || o.status === "confirmed"
                            ? "green"
                            : o.status === "cancelled"
                              ? "red"
                              : o.status === "preparing"
                                ? "orange"
                                : "yellow"
                        }`}
                        style={{ textTransform: "capitalize" }}
                      >
                        {o.status}
                      </span>
                    </td>
                    <td style={{ fontSize: 11, color: "var(--text-m)" }}>
                      {new Date(o.createdAt).toLocaleTimeString("en", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {todayOrders.length === 0 && (
            <div
              style={{
                textAlign: "center",
                padding: "50px",
                color: "var(--text-m)",
                fontSize: 13,
              }}
            >
              No orders today yet.
            </div>
          )}
        </div>
      )}

      {rejectModal && (
        <Modal title="Reject Order" onClose={() => setRejectModal(null)}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ fontSize: 13 }}>
              Select a reason for rejecting this COD order:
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
                Rejection Reason
              </div>
              <select
                className="input"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              >
                <option value="">Select reason...</option>
                <option>Customer unreachable after 3 attempts</option>
                <option>Out of delivery area</option>
                <option>Item unavailable</option>
                <option>Branch is closed</option>
                <option>Duplicate order</option>
                <option>Customer cancelled</option>
                <option>Incorrect order details</option>
              </select>
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1, justifyContent: "center", minWidth: 140 }}
                onClick={onRejectConfirm}
              >
                Confirm Reject
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setRejectModal(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
