import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../contexts/AppContext";
import { fmt, SectionHeader } from "../components/ui";
import api from "../services/api";
import { SOURCE_LABELS, PAYMENT_LABELS } from "../data/mockData";

const branchKey = (b) => String(b?.id || b?._id || "");
const branchLabel = (b) => (b ? b.city || b.name || "Branch" : "—");

const orderBranchId = (o) => {
  if (!o?.branchId) return "";
  if (typeof o.branchId === "object") {
    return String(o.branchId._id || o.branchId.id || "");
  }
  return String(o.branchId);
};

const REPORT_TYPES = [
  {
    id: "daily",
    label: "Daily Summary",
    desc: "Orders, revenue & top items for one day",
  },
  {
    id: "monthly",
    label: "Monthly Overview",
    desc: "Month-by-month revenue and orders",
  },
  {
    id: "customers",
    label: "Customer Report",
    desc: "Top customers by orders and spend",
  },
  {
    id: "range",
    label: "Date Range",
    desc: "Orders & revenue for a custom period",
  },
  {
    id: "pos",
    label: "POS Revenue",
    desc: "POS-sourced orders in the selected range",
  },
  {
    id: "cod",
    label: "COD Collection",
    desc: "Cash-on-delivery orders and totals",
  },
  {
    id: "cancellations",
    label: "Cancellations",
    desc: "Cancelled / rejected orders analysis",
  },
];

const downloadCsv = (filename, headers, rows) => {
  const csv = [headers, ...rows]
    .map((row) =>
      row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","),
    )
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export default function Reports() {
  const {
    orderList,
    getAccessibleBranches,
    activeBranchId,
    setActiveBranchId,
    addToast,
  } = useApp();

  const branches = getAccessibleBranches();

  const [reportType, setReportType] = useState("daily");
  const [branchFilter, setBranchFilter] = useState(activeBranchId || "all");
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split("T")[0];
  });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().split("T")[0]);
  const [dailyDate, setDailyDate] = useState(
    () => new Date().toISOString().split("T")[0],
  );

  const [loading, setLoading] = useState(false);
  const [dailyData, setDailyData] = useState(null);
  const [monthlyData, setMonthlyData] = useState([]);
  const [customerData, setCustomerData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setBranchFilter(activeBranchId || "all");
  }, [activeBranchId]);

  const onBranchFilterChange = (value) => {
    setBranchFilter(value);
    setActiveBranchId(value === "all" ? null : value);
  };

  const branchParams = useMemo(() => {
    const p = {};
    if (branchFilter !== "all") p.branchId = branchFilter;
    return p;
  }, [branchFilter]);

  const rangeOrders = useMemo(() => {
    const from = new Date(dateFrom);
    const to = new Date(dateTo + "T23:59:59");
    return orderList.filter((o) => {
      const bid = orderBranchId(o);
      if (branchFilter !== "all" && bid !== String(branchFilter)) return false;
      const d = new Date(o.createdAt);
      return d >= from && d <= to;
    });
  }, [orderList, branchFilter, dateFrom, dateTo]);

  const typedOrders = useMemo(() => {
    if (reportType === "pos") {
      return rangeOrders.filter((o) => o.source === "pos");
    }
    if (reportType === "cod") {
      return rangeOrders.filter((o) => o.paymentMethod === "cod");
    }
    if (reportType === "cancellations") {
      return rangeOrders.filter((o) => o.status === "cancelled");
    }
    return rangeOrders;
  }, [rangeOrders, reportType]);

  const rangeStats = useMemo(() => {
    const active = typedOrders.filter((o) => o.status !== "cancelled");
    const revenue = active.reduce((s, o) => s + Number(o.total || 0), 0);
    const tax = active.reduce((s, o) => s + Number(o.tax || 0), 0);
    const cancelled = typedOrders.filter((o) => o.status === "cancelled").length;
    const delivered = typedOrders.filter((o) => o.status === "delivered").length;
    const posRevenue = active
      .filter((o) => o.source === "pos")
      .reduce((s, o) => s + Number(o.total || 0), 0);
    const codRevenue = active
      .filter((o) => o.paymentMethod === "cod")
      .reduce((s, o) => s + Number(o.total || 0), 0);
    return {
      orders: typedOrders.length,
      revenue,
      tax,
      avg: typedOrders.length ? Math.round(revenue / Math.max(active.length, 1)) : 0,
      cancelled,
      delivered,
      posRevenue,
      codRevenue,
      completion: typedOrders.length
        ? Math.round((delivered / typedOrders.length) * 100)
        : 0,
    };
  }, [typedOrders]);

  const loadApiReports = useCallback(async () => {
    if (!["daily", "monthly", "customers"].includes(reportType)) {
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    try {
      if (reportType === "daily") {
        const res = await api.reports.getDaily({
          ...branchParams,
          date: dailyDate,
        });
        setDailyData(res.data || null);
      } else if (reportType === "monthly") {
        const res = await api.reports.getMonthly({
          ...branchParams,
          months: 6,
        });
        setMonthlyData(res.data || []);
      } else if (reportType === "customers") {
        const days = Math.max(
          1,
          Math.ceil(
            (new Date(dateTo) - new Date(dateFrom)) / 86400000,
          ) + 1,
        );
        const res = await api.reports.getCustomers({
          ...branchParams,
          days,
        });
        setCustomerData(res.data || null);
      }
    } catch (e) {
      setError(e.message || "Failed to load report");
      addToast(e.message || "Failed to load report", "error");
    } finally {
      setLoading(false);
    }
  }, [
    reportType,
    branchParams,
    dailyDate,
    dateFrom,
    dateTo,
    addToast,
  ]);

  useEffect(() => {
    loadApiReports();
  }, [loadApiReports]);

  const exportCSV = () => {
    const stamp = `${dateFrom}_to_${dateTo}`;

    if (reportType === "daily" && dailyData) {
      const s = dailyData.summary || {};
      downloadCsv(
        `daily-report-${dailyData.date || dailyDate}.csv`,
        ["Metric", "Value"],
        [
          ["Date", dailyData.date || dailyDate],
          ["Total Orders", s.totalOrders || 0],
          ["Revenue", s.totalRevenue || 0],
          ["Tax", s.totalTax || 0],
          ["Discount", s.totalDiscount || 0],
          ["Avg Order", Math.round(s.avgOrderValue || 0)],
          ["Delivered", s.delivered || 0],
          ["Cancelled", s.cancelled || 0],
        ],
      );
      addToast("CSV downloaded!", "success");
      return;
    }

    if (reportType === "monthly") {
      if (!monthlyData.length) {
        addToast("No monthly data to export", "info");
        return;
      }
      downloadCsv(
        `monthly-report.csv`,
        ["Month", "Orders", "Revenue", "Avg Order", "POS Revenue", "Web Revenue"],
        monthlyData.map((r) => [
          r.label,
          r.orders,
          r.revenue,
          r.avgOrder,
          r.posRevenue,
          r.webRevenue,
        ]),
      );
      addToast("CSV downloaded!", "success");
      return;
    }

    if (reportType === "customers") {
      const rows = customerData?.topCustomers || [];
      if (!rows.length) {
        addToast("No customer data to export", "info");
        return;
      }
      downloadCsv(
        `customers-report.csv`,
        ["Name", "Phone", "Orders", "Total Spent", "Last Order"],
        rows.map((c) => [
          c.name || "",
          c._id || "",
          c.orders,
          c.totalSpent,
          c.lastOrder ? new Date(c.lastOrder).toLocaleString() : "",
        ]),
      );
      addToast("CSV downloaded!", "success");
      return;
    }

    if (!typedOrders.length) {
      addToast("No orders to export", "info");
      return;
    }

    downloadCsv(
      `report-${reportType}-${stamp}.csv`,
      ["Branch", "Customer", "Phone", "Status", "Source", "Payment", "Total", "Tax", "Created At"],
      typedOrders.map((o) => {
        const b = branches.find((x) => branchKey(x) === orderBranchId(o));
        return [
          branchLabel(b),
          o.customerName || "",
          o.customerPhone || "",
          o.status,
          o.source,
          o.paymentMethod,
          o.total,
          o.tax || 0,
          new Date(o.createdAt).toLocaleString(),
        ];
      }),
    );
    addToast("CSV downloaded!", "success");
  };

  const currentMeta = REPORT_TYPES.find((r) => r.id === reportType);
  const exportCount =
    reportType === "daily"
      ? dailyData?.summary?.totalOrders || 0
      : reportType === "monthly"
        ? monthlyData.length
        : reportType === "customers"
          ? customerData?.topCustomers?.length || 0
          : typedOrders.length;

  return (
    <div className="page-content">
      <div>
        <h2
          style={{
            fontFamily: "'Plus Jakarta Sans',sans-serif",
            fontWeight: 800,
            fontSize: 18,
          }}
        >
          Reports
        </h2>
        <p style={{ fontSize: 12, color: "var(--text-m)", marginTop: 2 }}>
          Live reports from your orders — export as CSV
        </p>
      </div>

      <div className="grid-report">
        <div className="card" style={{ alignSelf: "start" }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: "var(--text-m)",
              marginBottom: 12,
              textTransform: "uppercase",
              letterSpacing: ".06em",
            }}
          >
            Report Type
          </div>
          {REPORT_TYPES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setReportType(r.id)}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "var(--r)",
                marginBottom: 4,
                cursor: "pointer",
                background: reportType === r.id ? "var(--accent-soft)" : "none",
                border: `1px solid ${
                  reportType === r.id ? "rgba(232,82,26,.35)" : "transparent"
                }`,
                transition: ".15s",
                textAlign: "left",
              }}
            >
              <div
                style={{
                  fontWeight: 600,
                  fontSize: 12,
                  color: reportType === r.id ? "var(--accent)" : "var(--text-s)",
                }}
              >
                {r.label}
              </div>
              <div style={{ fontSize: 10, color: "var(--text-m)", marginTop: 1 }}>
                {r.desc}
              </div>
            </button>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          <div className="card">
            <SectionHeader title="Configure Report" sub={currentMeta?.desc} />
            <div className="grid-form-2" style={{ gap: 14 }}>
              <div>
                <div style={{ fontSize:10, fontWeight:700, color:'var(--text-m)', marginBottom:5, textTransform:'uppercase', letterSpacing:'.06em' }}>Branch</div>
                <select
                  className="input"
                  value={branchFilter}
                  onChange={(e) => onBranchFilterChange(e.target.value)}
                >
                  <option value="all">All Branches</option>
                  {branches.map((b) => (
                    <option key={branchKey(b)} value={branchKey(b)}>
                      {branchLabel(b)}
                    </option>
                  ))}
                </select>
              </div>

              {reportType === "daily" ? (
                <div>
                  <div style={{ fontSize:10, fontWeight:700, color:'var(--text-m)', marginBottom:5, textTransform:'uppercase', letterSpacing:'.06em' }}>Date</div>
                  <input
                    className="input"
                    type="date"
                    value={dailyDate}
                    onChange={(e) => setDailyDate(e.target.value)}
                  />
                </div>
              ) : reportType !== "monthly" ? (
                <>
                  <div>
                    <div style={{ fontSize:10, fontWeight:700, color:'var(--text-m)', marginBottom:5, textTransform:'uppercase', letterSpacing:'.06em' }}>Date From</div>
                    <input
                      className="input"
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize:10, fontWeight:700, color:'var(--text-m)', marginBottom:5, textTransform:'uppercase', letterSpacing:'.06em' }}>Date To</div>
                    <input
                      className="input"
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                    />
                  </div>
                </>
              ) : (
                <div>
                  <div style={{ fontSize:10, fontWeight:700, color:'var(--text-m)', marginBottom:5, textTransform:'uppercase', letterSpacing:'.06em' }}>Period</div>
                  <div style={{ fontSize: 12, color: "var(--text-m)", paddingTop: 8 }}>
                    Last 6 months
                  </div>
                </div>
              )}
            </div>

            <div
              style={{
                display: "flex",
                gap: 10,
                marginTop: 18,
                flexWrap: "wrap",
              }}
            >
              {["daily", "monthly", "customers"].includes(reportType) && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={loadApiReports}
                  disabled={loading}
                >
                  {loading ? "Loading…" : "Refresh"}
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1, justifyContent: "center", minWidth: 160 }}
                onClick={exportCSV}
                disabled={loading || exportCount === 0}
              >
                Export CSV ({exportCount})
              </button>
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div
              style={{
                padding: "14px 18px",
                borderBottom: "1px solid var(--border)",
                background: "var(--elevated)",
              }}
            >
              <div
                style={{
                  fontFamily: "'Plus Jakarta Sans',sans-serif",
                  fontWeight: 700,
                  fontSize: 14,
                }}
              >
                {currentMeta?.label} — Preview
              </div>
              <div style={{ fontSize: 11, color: "var(--text-m)", marginTop: 2 }}>
                {reportType === "daily"
                  ? dailyDate
                  : reportType === "monthly"
                    ? "Last 6 months"
                    : `${new Date(dateFrom).toLocaleDateString("en", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })} – ${new Date(dateTo).toLocaleDateString("en", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}`}
                {branchFilter !== "all"
                  ? ` · ${branchLabel(
                      branches.find((b) => branchKey(b) === String(branchFilter)),
                    )}`
                  : " · All branches"}
              </div>
            </div>

            <div style={{ padding: 18 }}>
              {loading && (
                <div
                  style={{
                    textAlign: "center",
                    padding: 40,
                    color: "var(--text-m)",
                    fontSize: 13,
                  }}
                >
                  Loading report…
                </div>
              )}

              {error && !loading && (
                <div
                  style={{
                    textAlign: "center",
                    padding: 40,
                    color: "var(--red)",
                    fontSize: 13,
                  }}
                >
                  {error}
                </div>
              )}

              {!loading && !error && reportType === "daily" && (
                <DailyPreview data={dailyData} />
              )}

              {!loading && !error && reportType === "monthly" && (
                <MonthlyPreview data={monthlyData} />
              )}

              {!loading && !error && reportType === "customers" && (
                <CustomersPreview data={customerData} />
              )}

              {!loading &&
                !error &&
                ["range", "pos", "cod", "cancellations"].includes(reportType) && (
                  <RangePreview
                    stats={rangeStats}
                    orders={typedOrders}
                    branches={branches}
                    reportType={reportType}
                  />
                )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricGrid({ items }) {
  return (
    <div className="grid-3" style={{ marginBottom: 18 }}>
      {items.map((m) => (
        <div
          key={m.l}
          style={{
            background: "var(--elevated)",
            borderRadius: "var(--r)",
            padding: "12px 14px",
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
          <div
            style={{
              fontFamily: "'Plus Jakarta Sans',sans-serif",
              fontWeight: 900,
              fontSize: 18,
              color: m.c,
              marginTop: 4,
            }}
          >
            {m.v}
          </div>
        </div>
      ))}
    </div>
  );
}

function DailyPreview({ data }) {
  if (!data) {
    return (
      <div style={{ textAlign: "center", padding: 40, color: "var(--text-m)" }}>
        No data for this day
      </div>
    );
  }
  const s = data.summary || {};
  return (
    <>
      <MetricGrid
        items={[
          { l: "Revenue", v: fmt(s.totalRevenue || 0), c: "var(--accent)" },
          { l: "Orders", v: s.totalOrders || 0, c: "var(--blue)" },
          {
            l: "Avg Order",
            v: fmt(Math.round(s.avgOrderValue || 0)),
            c: "var(--green)",
          },
          { l: "Tax", v: fmt(s.totalTax || 0), c: "var(--purple)" },
          { l: "Delivered", v: s.delivered || 0, c: "var(--green)" },
          { l: "Cancelled", v: s.cancelled || 0, c: "var(--red)" },
        ]}
      />

      {(data.bySource || []).length > 0 && (
        <BreakdownTable
          title="By Source"
          rows={(data.bySource || []).map((r) => ({
            label: SOURCE_LABELS[r._id] || r._id || "—",
            count: r.count,
            revenue: r.revenue,
          }))}
        />
      )}

      {(data.byPayment || []).length > 0 && (
        <div style={{ marginTop: 16 }}>
          <BreakdownTable
            title="By Payment"
            rows={(data.byPayment || []).map((r) => ({
              label: PAYMENT_LABELS[r._id] || r._id || "—",
              count: r.count,
              revenue: r.revenue,
            }))}
          />
        </div>
      )}

      {(data.topItems || []).length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: "var(--text-m)",
              marginBottom: 8,
              textTransform: "uppercase",
              letterSpacing: ".05em",
            }}
          >
            Top Items
          </div>
          <div className="table-scroll">
            <table className="table" style={{ margin: 0, minWidth: 420 }}>
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Sold</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {(data.topItems || []).map((it, i) => (
                  <tr key={it._id || i}>
                    <td style={{ fontWeight: 700 }}>{it.name || "—"}</td>
                    <td>{it.sold}</td>
                    <td
                      style={{
                        fontFamily: "'JetBrains Mono',monospace",
                        fontWeight: 700,
                      }}
                    >
                      {fmt(it.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}

function MonthlyPreview({ data }) {
  if (!data?.length) {
    return (
      <div style={{ textAlign: "center", padding: 40, color: "var(--text-m)" }}>
        No monthly data yet
      </div>
    );
  }
  const totalRev = data.reduce((s, r) => s + Number(r.revenue || 0), 0);
  const totalOrders = data.reduce((s, r) => s + Number(r.orders || 0), 0);
  return (
    <>
      <MetricGrid
        items={[
          { l: "Total Revenue", v: fmt(totalRev), c: "var(--accent)" },
          { l: "Total Orders", v: totalOrders, c: "var(--blue)" },
          {
            l: "Months",
            v: data.length,
            c: "var(--green)",
          },
        ]}
      />
      <div className="table-scroll">
        <table className="table" style={{ margin: 0, minWidth: 520 }}>
          <thead>
            <tr>
              <th>Month</th>
              <th>Orders</th>
              <th>Revenue</th>
              <th>Avg</th>
              <th>POS</th>
              <th>Web/App</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.label}>
                <td style={{ fontWeight: 700 }}>{r.label}</td>
                <td>{r.orders}</td>
                <td
                  style={{
                    fontFamily: "'JetBrains Mono',monospace",
                    fontWeight: 700,
                  }}
                >
                  {fmt(r.revenue)}
                </td>
                <td style={{ fontFamily: "'JetBrains Mono',monospace" }}>
                  {fmt(r.avgOrder)}
                </td>
                <td style={{ fontFamily: "'JetBrains Mono',monospace" }}>
                  {fmt(r.posRevenue)}
                </td>
                <td style={{ fontFamily: "'JetBrains Mono',monospace" }}>
                  {fmt(r.webRevenue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function CustomersPreview({ data }) {
  const rows = data?.topCustomers || [];
  return (
    <>
      <MetricGrid
        items={[
          {
            l: "Registered Customers",
            v: data?.totalCustomers ?? 0,
            c: "var(--blue)",
          },
          { l: "Top Listed", v: rows.length, c: "var(--accent)" },
          {
            l: "Top Spend",
            v: fmt(rows[0]?.totalSpent || 0),
            c: "var(--green)",
          },
        ]}
      />
      {rows.length === 0 ? (
        <div style={{ textAlign: "center", padding: 24, color: "var(--text-m)" }}>
          No customer orders in this period
        </div>
      ) : (
        <div className="table-scroll">
          <table className="table" style={{ margin: 0, minWidth: 480 }}>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Phone</th>
                <th>Orders</th>
                <th>Spent</th>
                <th>Last Order</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c._id || c.name}>
                  <td style={{ fontWeight: 700 }}>{c.name || "—"}</td>
                  <td style={{ fontSize: 12 }}>{c._id || "—"}</td>
                  <td>{c.orders}</td>
                  <td
                    style={{
                      fontFamily: "'JetBrains Mono',monospace",
                      fontWeight: 700,
                    }}
                  >
                    {fmt(c.totalSpent)}
                  </td>
                  <td style={{ fontSize: 11, color: "var(--text-m)" }}>
                    {c.lastOrder
                      ? new Date(c.lastOrder).toLocaleDateString()
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function RangePreview({ stats, orders, branches, reportType }) {
  const branchRows = branches.map((b) => {
    const bid = branchKey(b);
    const bo = orders.filter((o) => orderBranchId(o) === bid);
    const active = bo.filter((o) => o.status !== "cancelled");
    const br = active.reduce((s, o) => s + Number(o.total || 0), 0);
    const bp = active
      .filter((o) => o.source === "pos")
      .reduce((s, o) => s + Number(o.total || 0), 0);
    const bc = bo.filter((o) => o.status === "cancelled").length;
    return { b, bo, br, bp, bc, active };
  });

  const metrics =
    reportType === "cancellations"
      ? [
          { l: "Cancelled", v: stats.cancelled, c: "var(--red)" },
          { l: "In Range", v: stats.orders, c: "var(--blue)" },
          {
            l: "Cancel %",
            v: `${stats.orders ? Math.round((stats.cancelled / stats.orders) * 100) : 0}%`,
            c: "var(--text-m)",
          },
        ]
      : [
          { l: "Revenue", v: fmt(stats.revenue), c: "var(--accent)" },
          { l: "Orders", v: stats.orders, c: "var(--blue)" },
          { l: "Avg Order", v: fmt(stats.avg), c: "var(--green)" },
          { l: "POS Revenue", v: fmt(stats.posRevenue), c: "var(--purple)" },
          { l: "COD Revenue", v: fmt(stats.codRevenue), c: "var(--yellow)" },
          { l: "Tax", v: fmt(stats.tax), c: "var(--cyan)" },
          { l: "Delivered", v: stats.delivered, c: "var(--green)" },
          { l: "Cancelled", v: stats.cancelled, c: "var(--red)" },
          { l: "Completion", v: `${stats.completion}%`, c: "var(--cyan)" },
        ];

  return (
    <>
      <MetricGrid items={metrics} />
      <div
        style={{
          borderRadius: "var(--r)",
          overflow: "hidden",
          border: "1px solid var(--border)",
        }}
      >
        <div className="table-scroll">
          <table className="table" style={{ margin: 0, minWidth: 520 }}>
            <thead>
              <tr>
                <th>Branch</th>
                <th>Orders</th>
                <th>Revenue</th>
                <th>POS Rev</th>
                <th>Cancelled</th>
                <th>Avg Value</th>
              </tr>
            </thead>
            <tbody>
              {branchRows.map(({ b, bo, br, bp, bc, active }) => (
                <tr key={branchKey(b)}>
                  <td style={{ fontWeight: 700 }}>{branchLabel(b)}</td>
                  <td>{bo.length}</td>
                  <td
                    style={{
                      fontFamily: "'JetBrains Mono',monospace",
                      fontWeight: 700,
                    }}
                  >
                    {fmt(br)}
                  </td>
                  <td style={{ fontFamily: "'JetBrains Mono',monospace" }}>
                    {fmt(bp)}
                  </td>
                  <td style={{ color: bc > 0 ? "var(--red)" : "var(--text-m)" }}>
                    {bc}
                  </td>
                  <td style={{ fontFamily: "'JetBrains Mono',monospace" }}>
                    {fmt(active.length ? Math.round(br / active.length) : 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {orders.length === 0 && (
        <div
          style={{
            textAlign: "center",
            padding: "24px 0 8px",
            color: "var(--text-m)",
            fontSize: 12,
          }}
        >
          No orders match this report filter
        </div>
      )}
    </>
  );
}

function BreakdownTable({ title, rows }) {
  return (
    <div>
      <div
        style={{
          fontSize: 11,
          fontWeight: 700,
          color: "var(--text-m)",
          marginBottom: 8,
          textTransform: "uppercase",
          letterSpacing: ".05em",
        }}
      >
        {title}
      </div>
      <div className="table-scroll">
        <table className="table" style={{ margin: 0, minWidth: 360 }}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Orders</th>
              <th>Revenue</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <td style={{ fontWeight: 700 }}>{r.label}</td>
                <td>{r.count}</td>
                <td
                  style={{
                    fontFamily: "'JetBrains Mono',monospace",
                    fontWeight: 700,
                  }}
                >
                  {fmt(r.revenue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
