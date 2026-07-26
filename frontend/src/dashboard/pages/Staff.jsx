import React, { useMemo, useState, useEffect } from "react";
import { useApp } from "../contexts/AppContext";
import { Modal } from "../components/ui";
import {
  ROLES,
  ROLE_LABELS,
  ROLE_COLORS,
  PERMISSIONS,
  ACTION_LABELS,
  ACTION_GROUPS,
  INVITE_ROLES,
  getDefaultPermissionsForRole,
} from "../data/mockData";

const ACCOUNT_STATUS_LABELS = {
  active: "Active",
  blocked: "Blocked",
  inactive: "Inactive",
};

const bid = (b) => String(b?.id || b?._id || b || "");
const uid = (u) => String(u?.id || u?._id || "");

const labelCss = {
  fontSize: 10,
  fontWeight: 700,
  color: "var(--text-m)",
  marginBottom: 5,
  textTransform: "uppercase",
  letterSpacing: ".06em",
};

function CredentialsModal({ data, onClose, addToast }) {
  if (!data) return null;

  const copy = async (text, what) => {
    try {
      await navigator.clipboard.writeText(String(text || ""));
      addToast?.(`${what || "Value"} copied`, "success");
    } catch {
      addToast?.("Copy failed", "error");
    }
  };

  return (
    <Modal title="Staff Login Credentials" onClose={onClose} maxWidth={480}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div
          style={{
            background: "var(--green-soft)",
            border: "1px solid rgba(16,217,126,.35)",
            borderRadius: "var(--r)",
            padding: "12px 14px",
            fontSize: 12,
            color: "var(--green)",
          }}
        >
          {data.emailSent
            ? `Login details were emailed to ${data.email}.`
            : "Email could not be sent. Copy the credentials below and share them with the staff member."}
        </div>

        <div>
          <div style={labelCss}>Staff Member</div>
          <div style={{ fontWeight: 700 }}>{data.name}</div>
        </div>

        <div>
          <div style={labelCss}>Login URL</div>
          <div className="modal-copy-row">
            <input
              className="input"
              readOnly
              value={data.loginUrl || `${window.location.origin}/admin`}
            />
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => copy(data.loginUrl || `${window.location.origin}/admin`, "URL")}
            >
              Copy
            </button>
          </div>
        </div>

        <div>
          <div style={labelCss}>Email</div>
          <div className="modal-copy-row">
            <input className="input" readOnly value={data.email} />
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => copy(data.email, "Email")}
            >
              Copy
            </button>
          </div>
        </div>

        <div>
          <div style={labelCss}>Password</div>
          <div className="modal-copy-row">
            <input
              className="input"
              readOnly
              value={data.tempPassword || "(not returned)"}
              style={{ fontFamily: "'JetBrains Mono',monospace", fontWeight: 700 }}
            />
            {data.tempPassword && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => copy(data.tempPassword, "Password")}
              >
                Copy
              </button>
            )}
          </div>
        </div>

        <p style={{ fontSize: 11, color: "var(--text-m)" }}>
          They can sign in at <strong>/admin</strong>, then change the password from
          Settings → Security.
        </p>

        <div className="modal-actions">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function Staff() {
  const {
    userList,
    addStaff,
    removeStaff,
    updateStaff,
    updateStaffPermissions,
    resetStaffPassword,
    currentUser,
    getAccessibleBranches,
    fetchStaff,
    addToast,
    activeBranchId,
    branchList,
  } = useApp();

  const branches = getAccessibleBranches();
  const activeBranch = useMemo(
    () =>
      activeBranchId
        ? branchList.find((b) => bid(b) === String(activeBranchId)) ||
          branches.find((b) => bid(b) === String(activeBranchId))
        : null,
    [activeBranchId, branchList, branches],
  );
  const [showModal, setShowModal] = useState(false);
  const [showPermModal, setShowPermModal] = useState(null);
  const [permEditMode, setPermEditMode] = useState(false);
  const [permDraft, setPermDraft] = useState([]);
  const [credentialsModal, setCredentialsModal] = useState(null);
  const [editUser, setEditUser] = useState(null);
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [resetting, setResetting] = useState(false);
  const [savingPerms, setSavingPerms] = useState(false);
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: ROLES.COUNTER,
    branchIds: [],
    phone: "",
    status: "active",
    permissions: getDefaultPermissionsForRole(ROLES.COUNTER),
  });
  const [resetTarget, setResetTarget] = useState(null);
  const [resetPassword, setResetPassword] = useState("");

  useEffect(() => {
    fetchStaff?.();
    // intentionally once on mount — fetchStaff is not memoized in context
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const branchKey = activeBranchId ? String(activeBranchId) : null;
    return userList.filter((u) => {
      if (branchKey) {
        const staffBranches = (u.branchIds || []).map((b) => bid(b));
        const parent = bid(u.parentBranchId);
        if (!staffBranches.includes(branchKey) && parent !== branchKey) return false;
      }
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      if (statusFilter !== "all" && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(u.name || "").toLowerCase().includes(q) ||
        String(u.email || "").toLowerCase().includes(q) ||
        String(u.phone || "").toLowerCase().includes(q)
      );
    });
  }, [userList, roleFilter, statusFilter, search, activeBranchId]);

  const branchLabel = (b) => b.city || b.name || "Branch";

  const staffBranchNames = (u) => {
    const ids = (u.branchIds || []).map((b) => bid(b));
    if (!ids.length) return "No branch assigned";
    const names = ids
      .map((id) => {
        const fromPop = (u.branchIds || []).find((b) => typeof b === "object" && bid(b) === id);
        if (fromPop?.city || fromPop?.name) return fromPop.city || fromPop.name;
        const b = branches.find((x) => bid(x) === id);
        return b ? branchLabel(b) : null;
      })
      .filter(Boolean);
    return names.length ? names.join(", ") : `${ids.length} branch access`;
  };

  const openAdd = () => {
    setEditUser(null);
    const defaultBranches = activeBranchId
      ? [String(activeBranchId)]
      : branches.length === 1
        ? [bid(branches[0])]
        : [];
    const role = ROLES.COUNTER;
    setForm({
      name: "",
      email: "",
      password: "",
      role,
      branchIds: defaultBranches,
      phone: "",
      status: "active",
      permissions: getDefaultPermissionsForRole(role),
    });
    setShowModal(true);
  };

  const openEdit = (u) => {
    setEditUser(u);
    setForm({
      name: u.name || "",
      email: u.email || "",
      password: "",
      role: u.role,
      branchIds: (u.branchIds || []).map((b) => bid(b)).filter(Boolean),
      phone: u.phone || "",
      status: u.status || "active",
      permissions: u.permissions?.length
        ? [...u.permissions]
        : getDefaultPermissionsForRole(u.role),
    });
    setShowModal(true);
  };

  const openPermissions = (u) => {
    const perms = u.permissions?.length
      ? [...u.permissions]
      : getDefaultPermissionsForRole(u.role);
    setPermDraft(perms);
    setPermEditMode(false);
    setShowPermModal(uid(u));
  };

  const handleSave = async () => {
    if (!form.name.trim() || !form.email.trim()) {
      addToast("Name and email are required", "warning");
      return;
    }
    if (!editUser && form.password.trim() && form.password.trim().length < 6) {
      addToast("Password must be at least 6 characters", "warning");
      return;
    }
    if (branches.length > 0 && form.branchIds.length === 0) {
      addToast("Assign at least one branch", "warning");
      return;
    }
    if (!form.permissions?.length) {
      addToast("Select at least one permission", "warning");
      return;
    }

    setSaving(true);
    try {
      const data = {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        role: form.role,
        branchIds: form.branchIds,
        phone: form.phone || "",
        status: form.status,
      };

      if (editUser) {
        data.permissions = form.permissions;
        await updateStaff(uid(editUser), data);
        setShowModal(false);
        await fetchStaff?.();
      } else {
        data.permissions = form.permissions;
        if (form.password.trim()) data.password = form.password.trim();
        const result = await addStaff(data);
        setShowModal(false);
        setCredentialsModal({
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          tempPassword: result.tempPassword,
          emailSent: result.emailSent,
          loginUrl: result.loginUrl || `${window.location.origin}/admin`,
        });
        await fetchStaff?.();
      }
    } catch {
      /* toast in context */
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (u, customPassword) => {
    const pwd = customPassword?.trim() || "";
    if (pwd && pwd.length < 6) {
      addToast("Password must be at least 6 characters", "warning");
      return;
    }
    setResetting(true);
    try {
      const res = await resetStaffPassword(uid(u), pwd || undefined);
      setResetTarget(null);
      setResetPassword("");
      setCredentialsModal({
        name: u.name,
        email: u.email,
        tempPassword: res.tempPassword,
        emailSent: res.emailSent,
        loginUrl: res.loginUrl || `${window.location.origin}/admin`,
      });
    } catch {
      /* toast handled */
    } finally {
      setResetting(false);
    }
  };

  const handleRemove = async (u) => {
    const id = uid(u);
    if (!window.confirm(`Remove ${u.name}? They will lose dashboard access.`)) return;
    setRemovingId(id);
    try {
      await removeStaff(id);
    } catch {
      /* toast */
    } finally {
      setRemovingId(null);
    }
  };

  const toggleBranch = (bId) =>
    setForm((f) => ({
      ...f,
      branchIds: f.branchIds.includes(bId)
        ? f.branchIds.filter((x) => x !== bId)
        : [...f.branchIds, bId],
    }));

  const toggleFormPerm = (action) =>
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(action)
        ? f.permissions.filter((a) => a !== action)
        : [...f.permissions, action],
    }));

  const setFormRole = (role) =>
    setForm((f) => ({
      ...f,
      role,
      permissions: getDefaultPermissionsForRole(role),
    }));

  const rolePreviewActions = useMemo(() => {
    const defaults = getDefaultPermissionsForRole(form.role);
    // Keep any custom extras already toggled on
    const extra = (form.permissions || []).filter((p) => !defaults.includes(p));
    return [...defaults, ...extra];
  }, [form.role, form.permissions]);

  const togglePerm = (action) => {
    setPermDraft((prev) =>
      prev.includes(action) ? prev.filter((a) => a !== action) : [...prev, action],
    );
  };

  const saveCustomPermissions = async () => {
    if (!showPermModal) return;
    setSavingPerms(true);
    try {
      await updateStaffPermissions(showPermModal, permDraft);
      setShowPermModal(null);
      setPermEditMode(false);
      await fetchStaff?.();
    } catch {
      /* toast */
    } finally {
      setSavingPerms(false);
    }
  };

  const canEditPerms =
    currentUser?.role === ROLES.CLIENT_ADMIN ||
    currentUser?.role === "client_admin" ||
    currentUser?.role === "superadmin" ||
    currentUser?.role === ROLES.SUPER_ADMIN;

  const permUser = showPermModal
    ? userList.find((u) => uid(u) === String(showPermModal))
    : null;
  const roleActions = permDraft;
  const rolePages = permUser
    ? PERMISSIONS[permUser.role]?.pages?.includes("*")
      ? ["all"]
      : PERMISSIONS[permUser.role]?.pages || []
    : [];

  const activeCount = userList.filter((u) => u.status === "active").length;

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
            Staff & Roles
          </h2>
          <p style={{ fontSize: 12, color: "var(--text-m)", marginTop: 2 }}>
            {activeBranch
              ? `${activeBranch.city || activeBranch.name} · ${filtered.length} staff`
              : `${userList.length} members · ${activeCount} active`}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openAdd}>
          + Invite Member
        </button>
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <input
          className="input"
          style={{ flex: "1 1 180px", minWidth: 140, maxWidth: 280 }}
          placeholder="Search name, email, phone…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="input"
          style={{ width: "auto", padding: "6px 10px", fontSize: 12 }}
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
        >
          <option value="all">All Roles</option>
          {INVITE_ROLES.map((k) => (
            <option key={k} value={k}>
              {ROLE_LABELS[k]}
            </option>
          ))}
        </select>
        <select
          className="input"
          style={{ width: "auto", padding: "6px 10px", fontSize: 12 }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="blocked">Blocked</option>
          <option value="inactive">Inactive</option>
        </select>
        <span
          style={{
            fontSize: 12,
            color: "var(--text-m)",
            marginLeft: "auto",
          }}
        >
          {filtered.length} shown
        </span>
      </div>

      <div className="grid3">
        {filtered.map((s, i) => {
          const id = uid(s);
          const color = s.color || "#6366f1";
          const avatar =
            s.avatar ||
            String(s.name || "ST")
              .split(" ")
              .map((n) => n[0])
              .join("")
              .toUpperCase()
              .slice(0, 2);
          return (
            <div
              key={id}
              className="card fade-up"
              style={{
                animationDelay: `${i * 40}ms`,
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: `${color}22`,
                    border: `2px solid ${color}44`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 800,
                    fontSize: 14,
                    color,
                    flexShrink: 0,
                  }}
                >
                  {avatar}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{s.name}</div>
                  <div style={{ fontSize: 11, color: "var(--text-m)", marginTop: 1 }}>
                    {ROLE_LABELS[s.role] || s.role}
                  </div>
                </div>
                <span
                  className={`badge badge-${
                    s.status === "active"
                      ? "green"
                      : s.status === "blocked"
                        ? "red"
                        : "gray"
                  }`}
                >
                  {ACCOUNT_STATUS_LABELS[s.status] || s.status}
                </span>
              </div>

              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--text-m)",
                    overflowWrap: "anywhere",
                  }}
                >
                  {s.email}
                </div>
                {s.phone ? (
                  <div style={{ fontSize: 11, color: "var(--text-m)", marginTop: 3 }}>
                    {s.phone}
                  </div>
                ) : null}
                <div style={{ fontSize: 11, color: "var(--text-m)", marginTop: 3 }}>
                  {staffBranchNames(s)}
                </div>
                <div style={{ fontSize: 10, color: "var(--text-m)", marginTop: 3 }}>
                  Joined{" "}
                  {s.createdAt
                    ? new Date(s.createdAt).toLocaleDateString("en", {
                        month: "short",
                        year: "numeric",
                      })
                    : "—"}
                </div>
                <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span className="badge badge-gray" style={{ fontSize: 9 }}>
                    {(s.permissions?.length ||
                      getDefaultPermissionsForRole(s.role).length)}{" "}
                    permissions
                  </span>
                </div>
              </div>

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ flex: 1, justifyContent: "center", fontSize: 11, minWidth: 90 }}
                  onClick={() => openPermissions(s)}
                >
                  Permissions
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ flex: 1, justifyContent: "center", fontSize: 11, minWidth: 90 }}
                  onClick={() => openEdit(s)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ flex: 1, justifyContent: "center", fontSize: 11, minWidth: 90 }}
                  onClick={() => {
                    setResetTarget(s);
                    setResetPassword("");
                  }}
                >
                  Reset Pwd
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ flex: 1, justifyContent: "center", fontSize: 11, minWidth: 90 }}
                  disabled={removingId === id}
                  onClick={() => handleRemove(s)}
                >
                  {removingId === id ? "…" : "Remove"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div
          className="card"
          style={{
            textAlign: "center",
            padding: 40,
            color: "var(--text-m)",
            fontSize: 13,
          }}
        >
          {userList.length === 0 ? (
            <>
              No staff members yet. Click <strong>+ Invite Member</strong> to add your
              first team member.
            </>
          ) : (
            "No staff match your filters."
          )}
        </div>
      )}

      <CredentialsModal
        data={credentialsModal}
        onClose={() => setCredentialsModal(null)}
        addToast={addToast}
      />

      {resetTarget && (
        <Modal
          title={`Reset Password — ${resetTarget.name}`}
          onClose={() => !resetting && setResetTarget(null)}
          maxWidth={420}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ fontSize: 12, color: "var(--text-m)" }}>
              Leave blank to auto-generate a password, or set one manually below.
            </p>
            <div>
              <div style={labelCss}>New Password (optional)</div>
              <input
                className="input"
                type="text"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Min 6 characters"
              />
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={resetting}
                onClick={() => handleResetPassword(resetTarget, resetPassword)}
              >
                {resetting ? "Resetting…" : "Reset Password"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={resetting}
                onClick={() => setResetTarget(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </Modal>
      )}

      {showPermModal && permUser && (
        <Modal
          title={`Permissions — ${permUser.name}`}
          onClose={() => !savingPerms && setShowPermModal(null)}
          maxWidth={620}
        >
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                display: "flex",
                gap: 10,
                alignItems: "center",
                marginBottom: 14,
                flexWrap: "wrap",
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: `${permUser.color || "#6366f1"}22`,
                  border: `2px solid ${(permUser.color || "#6366f1")}44`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  fontSize: 13,
                  color: permUser.color || "#6366f1",
                }}
              >
                {permUser.avatar || "ST"}
              </div>
              <div>
                <div style={{ fontWeight: 700 }}>{permUser.name}</div>
                <span
                  className={`badge badge-${ROLE_COLORS[permUser.role] || "gray"}`}
                >
                  {ROLE_LABELS[permUser.role] || permUser.role}
                </span>
              </div>
              {canEditPerms && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ marginLeft: "auto", fontSize: 11 }}
                  onClick={() => setPermEditMode((v) => !v)}
                >
                  {permEditMode ? "View Only" : "Edit Permissions"}
                </button>
              )}
            </div>

            <div style={{ marginBottom: 16 }}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: "var(--text-m)",
                  textTransform: "uppercase",
                  letterSpacing: ".06em",
                  marginBottom: 8,
                }}
              >
                Page Access
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {rolePages.includes("all") ? (
                  <span className="badge badge-green">All Pages</span>
                ) : (
                  rolePages.map((pg) => (
                    <span
                      key={pg}
                      className="badge badge-blue"
                      style={{ textTransform: "capitalize" }}
                    >
                      {pg}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: "var(--text-m)",
                textTransform: "uppercase",
                letterSpacing: ".06em",
                marginBottom: 10,
              }}
            >
              Action Permissions
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                maxHeight: "min(360px, 50vh)",
                overflowY: "auto",
              }}
            >
              {Object.entries(ACTION_GROUPS).map(([groupName, groupActions]) => (
                <div key={groupName}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "var(--text-s)",
                      marginBottom: 6,
                    }}
                  >
                    {groupName}
                  </div>
                  <div className="grid-form-2" style={{ gap: 4 }}>
                    {groupActions.map((action) => {
                      const isAllowed = roleActions.includes(action);
                      return (
                        <button
                          key={action}
                          type="button"
                          disabled={!permEditMode}
                          onClick={() => permEditMode && togglePerm(action)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            padding: "6px 10px",
                            borderRadius: "var(--r)",
                            background: "var(--elevated)",
                            opacity: isAllowed ? 1 : 0.45,
                            border: "1px solid var(--border)",
                            cursor: permEditMode ? "pointer" : "default",
                            textAlign: "left",
                          }}
                        >
                          <span
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: 3,
                              background: isAllowed ? "var(--green)" : "var(--border)",
                              border: `1px solid ${
                                isAllowed ? "var(--green)" : "var(--border)"
                              }`,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flexShrink: 0,
                            }}
                          >
                            {isAllowed && (
                              <svg
                                width="8"
                                height="8"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="#fff"
                                strokeWidth="3"
                              >
                                <polyline points="20,6 9,17 4,12" />
                              </svg>
                            )}
                          </span>
                          <span
                            style={{
                              fontSize: 11,
                              color: isAllowed ? "var(--text-s)" : "var(--text-m)",
                            }}
                          >
                            {ACTION_LABELS[action] || action}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="modal-actions">
            {permEditMode && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={savingPerms}
                onClick={saveCustomPermissions}
              >
                {savingPerms ? "Saving…" : "Save Permissions"}
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                openEdit(permUser);
                setShowPermModal(null);
              }}
            >
              Edit Role
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setShowPermModal(null)}
            >
              Close
            </button>
          </div>
        </Modal>
      )}

      {showModal && (
        <Modal
          title={editUser ? "Edit Team Member" : "Invite Team Member"}
          onClose={() => !saving && setShowModal(false)}
          maxWidth={560}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="grid-form-2">
              <div className="span-full">
                <div style={labelCss}>Full Name *</div>
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Full name"
                />
              </div>
              <div>
                <div style={labelCss}>Email *</div>
                <input
                  className="input"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="name@example.com"
                  disabled={!!editUser}
                />
              </div>
              <div>
                <div style={labelCss}>Phone</div>
                <input
                  className="input"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="+92 300…"
                />
              </div>
              <div>
                <div style={labelCss}>Role *</div>
                <select
                  className="input"
                  value={form.role}
                  onChange={(e) => setFormRole(e.target.value)}
                >
                  {INVITE_ROLES.map((k) => (
                    <option key={k} value={k}>
                      {ROLE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              {editUser && (
                <div>
                  <div style={labelCss}>Account Status</div>
                  <select
                    className="input"
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                  >
                    <option value="active">Active</option>
                    <option value="blocked">Blocked</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              )}
            </div>

            {form.role && (
              <div
                style={{
                  background: "var(--elevated)",
                  borderRadius: "var(--r)",
                  padding: "12px 14px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    marginBottom: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "var(--text-s)",
                    }}
                  >
                    Permissions — {ROLE_LABELS[form.role]}
                  </div>
                  <div style={{ fontSize: 10, color: "var(--text-m)" }}>
                    {(form.permissions || []).length} selected
                  </div>
                </div>
                <div style={{ fontSize: 10, color: "var(--text-m)", marginBottom: 10 }}>
                  Toggle which permissions to allow. Role change resets to role defaults.
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                    maxHeight: 200,
                    overflowY: "auto",
                  }}
                >
                  {rolePreviewActions.map((action) => {
                    const on = (form.permissions || []).includes(action);
                    return (
                      <button
                        key={action}
                        type="button"
                        onClick={() => toggleFormPerm(action)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "7px 10px",
                          borderRadius: "var(--r)",
                          background: on ? "var(--surface)" : "transparent",
                          opacity: on ? 1 : 0.55,
                          border: "1px solid var(--border)",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <span
                          style={{
                            width: 14,
                            height: 14,
                            borderRadius: 3,
                            background: on ? "var(--green)" : "var(--border)",
                            border: `1px solid ${on ? "var(--green)" : "var(--border)"}`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          {on && (
                            <svg
                              width="8"
                              height="8"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="#fff"
                              strokeWidth="3"
                            >
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                          )}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text)" }}>
                          {ACTION_LABELS[action] || action}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: 10, padding: "4px 10px" }}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        permissions: [...getDefaultPermissionsForRole(f.role)],
                      }))
                    }
                  >
                    Select all (role)
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: 10, padding: "4px 10px" }}
                    onClick={() => setForm((f) => ({ ...f, permissions: [] }))}
                  >
                    Clear all
                  </button>
                </div>
              </div>
            )}

            {branches.length > 0 && (
              <div>
                <div style={labelCss}>Branch Access *</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {branches.map((b) => {
                    const id = bid(b);
                    const on = form.branchIds.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleBranch(id)}
                        style={{
                          padding: "5px 12px",
                          borderRadius: 99,
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: "pointer",
                          border: "1px solid",
                          transition: ".12s",
                          borderColor: on ? "var(--accent)" : "var(--border)",
                          background: on ? "var(--accent-soft)" : "var(--elevated)",
                          color: on ? "var(--accent)" : "var(--text-s)",
                        }}
                      >
                        {branchLabel(b)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!editUser && (
              <>
                <div>
                  <div style={labelCss}>Password</div>
                  <input
                    className="input"
                    type="text"
                    value={form.password}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, password: e.target.value }))
                    }
                    placeholder="Set manually (min 6 chars) or leave blank to auto-generate"
                  />
                </div>
                <div
                  style={{
                    background: "var(--elevated)",
                    borderRadius: "var(--r)",
                    padding: "10px 14px",
                    fontSize: 11,
                    color: "var(--text-m)",
                  }}
                >
                  After creating, the password appears on screen to copy. Email is sent
                  automatically if SMTP is configured on the server.
                </div>
              </>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSave}
                disabled={saving}
              >
                {saving
                  ? "Saving…"
                  : editUser
                    ? "Save Changes"
                    : "Create Staff Account"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowModal(false)}
                disabled={saving}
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
