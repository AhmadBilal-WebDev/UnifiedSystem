
import React, {
  createContext, useContext, useState,
  useCallback, useEffect, useRef,
} from "react";
import api, { setToken, clearToken, getToken } from "../services/api.js";
import { ROLES, PERMISSIONS, PAGE_PERMISSION_HINTS, getDefaultNavForRole } from "../data/mockData.js"; // keep enums/labels

const AppContext = createContext(null);

export function AppProvider({ children }) {
  // ── Auth state ──────────────────────────────────────────────────────────
  const [currentUser,   setCurrentUser  ] = useState(null);
  const [authLoading,   setAuthLoading  ] = useState(true);  // restoring session

  // ── Data state ──────────────────────────────────────────────────────────
  const [branchList,    setBranchList   ] = useState([]);
  const [productList,   setProductList  ] = useState([]);
  const [orderList,     setOrderList    ] = useState([]);
  const [userList,      setUserList     ] = useState([]);
  const [inventoryList, setInventoryList] = useState([]);
  const [notifList,     setNotifList    ] = useState([]);
  const [categoryList,  setCategoryList ] = useState([]);
  const [dashStats,     setDashStats    ] = useState(null);

  // ── UI state ────────────────────────────────────────────────────────────
  const [toasts,           setToasts         ] = useState([]);
  const [activeBranchId,   setActiveBranchId ] = useState(null);
  const [activeClientId,   setActiveClientId ] = useState(null);
  const [activeNav,        setActiveNav      ] = useState("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen,   setMobileMenuOpen  ] = useState(false);
  const [theme,            setTheme          ] = useState(
    () => localStorage.getItem("ros-theme") || "dark"
  );
  const [highlightOrderId, setHighlightOrderId] = useState(null);
  const [loading,          setLoading        ] = useState({});

  // Polling ref
  const pollRef = useRef(null);

  // ── Theme ────────────────────────────────────────────────────────────────
  // NOTE: data-theme is applied directly on the .dashboard-shell element in
  // DashboardApp.jsx (via the `theme` value below), NOT on document.documentElement.
  // Setting it on <html> would (a) never match dashboard.css's scoped
  // `.dashboard-shell[data-theme=...]` selectors, and (b) leak the dashboard's
  // theme attribute onto the customer website's <html> element globally.
  useEffect(() => {
    localStorage.setItem("ros-theme", theme);
  }, [theme]);
  const toggleTheme = useCallback(() => setTheme(t => t === "dark" ? "light" : "dark"), []);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 768) setMobileMenuOpen(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const openMobileMenu  = useCallback(() => setMobileMenuOpen(true),  []);
  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);
  const navigateTo = useCallback((nav) => {
    setActiveNav(nav);
    setMobileMenuOpen(false);
  }, []);

  // ── Toasts ────────────────────────────────────────────────────────────────
  const addToast = useCallback((message, type = "info", duration = 3500) => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), duration);
  }, []);
  const removeToast = useCallback((id) => setToasts(prev => prev.filter(t => t.id !== id)), []);

  // ── Helpers ──────────────────────────────────────────────────────────────
  const setLoad = (key, val) => setLoading(prev => ({ ...prev, [key]: val }));

  const refId = (value) => {
    if (!value) return null;
    if (typeof value === "object" && value._id) return String(value._id);
    return String(value);
  };

  // Map backend user object (role strings differ slightly) to frontend ROLES
  const mapRole = (backendRole) => {
    const map = {
      superadmin:     ROLES.SUPER_ADMIN,
      client_admin:   ROLES.CLIENT_ADMIN,
      branch_manager: ROLES.BRANCH_MANAGER,
      counter:        ROLES.COUNTER,
      editor:         ROLES.EDITOR,
      viewer:         ROLES.VIEWER,
      kitchen:        ROLES.KITCHEN,
    };
    return map[backendRole] || backendRole;
  };

  // ── Restore session on mount ─────────────────────────────────────────────
  useEffect(() => {
    const restore = async () => {
      const token = getToken();
      if (!token) { setAuthLoading(false); return; }
      try {
        const { data } = await api.auth.getMe();
        applyLogin(data);
      } catch (e) {
        clearToken();
      } finally {
        setAuthLoading(false);
      }
    };
    restore();
  }, []);

  // ── Load data whenever user/branch changes ───────────────────────────────
  useEffect(() => {
    if (!currentUser) return;
    loadAll();
    // Poll notifications every 30s
    pollRef.current = setInterval(fetchNotifications, 30000);
    return () => clearInterval(pollRef.current);
  }, [currentUser, activeBranchId]);

  const loadAll = async () => {
    await Promise.allSettled([
      fetchBranches(),
      fetchOrders(),
      fetchProducts(),
      fetchCategories(),
      fetchInventory(),
      fetchNotifications(),
      fetchStaff(),
      fetchPOSTransactions(),
    ]);
  };

  // ── Apply login ───────────────────────────────────────────────────────────
  // Client admins start on All Branches so they see every branch by default
  const applyLogin = (userData) => {
    const branchIds = (userData.branchIds || []).map((b) => refId(b)).filter(Boolean);
    const branchId = refId(userData.branchId) || branchIds[0] || null;
    const role = mapRole(userData.role);

    const frontendUser = {
      id:           userData.id || userData._id,
      name:         userData.name,
      email:        userData.email,
      phone:        userData.phone || "",
      role,
      accountType:  userData.accountType,
      restaurantId: refId(userData.restaurantId),
      branchId,
      branchIds,
      permissions:  userData.permissions || [],
      avatar:       userData.avatar || userData.name?.slice(0,2).toUpperCase(),
      color:        userData.color || "#6366f1",
    };
    setCurrentUser(frontendUser);
    setActiveClientId(frontendUser.restaurantId || null);
    // Owners / superadmin → All Branches; staff → their branch
    if (role === ROLES.SUPER_ADMIN || role === ROLES.CLIENT_ADMIN || role === "superadmin" || role === "client_admin") {
      setActiveBranchId(null);
    } else if (branchId) {
      setActiveBranchId(branchId);
    }
    setActiveNav(getDefaultNavForRole(frontendUser.role));
  };

  // ── Auth ─────────────────────────────────────────────────────────────────
  const login = useCallback(async (email, password) => {
    setLoad("login", true);
    try {
      const res = await api.auth.login(email, password);
      setToken(res.token);
      applyLogin(res.user);
      addToast(`Welcome back, ${res.user.name}!`, "success");
      return { success: true };
    } catch (err) {
      addToast(err.message || "Login failed.", "error");
      return { success: false, message: err.message };
    } finally {
      setLoad("login", false);
    }
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setCurrentUser(null);
    setActiveBranchId(null);
    setActiveNav("dashboard");
    setBranchList([]);
    setProductList([]);
    setOrderList([]);
    setUserList([]);
    setInventoryList([]);
    setNotifList([]);
    setCategoryList([]);
    clearInterval(pollRef.current);
  }, []);

  // ── Permission check ──────────────────────────────────────────────────────
  const hasPermission = useCallback((action) => {
    if (!currentUser) return false;
    const role = currentUser.role;
    if (role === ROLES.SUPER_ADMIN || role === "superadmin") return true;
    if (role === ROLES.CLIENT_ADMIN || role === "client_admin") return true;

    const p = PERMISSIONS[role];
    if (!p) return false;
    if (p.pages?.includes("*") || p.actions?.includes("*")) return true;
    if (p.pages?.includes(action)) return true;
    if (p.actions?.includes(action)) return true;

    // Granular backend permissions (e.g. orders.view → orders page)
    const hints = PAGE_PERMISSION_HINTS[action];
    if (hints?.some((h) => currentUser.permissions?.some((p) => p === h || p.startsWith(h)))) {
      return true;
    }

    if (currentUser.permissions?.includes(action)) return true;
    return false;
  }, [currentUser]);

  // ── Branches ─────────────────────────────────────────────────────────────
  const fetchBranches = async () => {
    try {
      const res = await api.branches.getAll();
      setBranchList((res.data || []).map(b => ({
        ...b,
        id: b._id || b.id,
        name: b.name || b.branchName || "Branch",
      })));
    } catch (e) { console.warn("fetchBranches:", e.message); }
  };

  const updateBranch = useCallback(async (id, updates) => {
    try {
      const res = await api.branches.update(id, updates);
      setBranchList(prev => prev.map(b => b.id === id || b._id === id ? { ...b, ...res.data, id: res.data._id || id } : b));
      addToast("Branch updated!", "success");
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  const addBranch = useCallback(async (data) => {
    try {
      const res = await api.branches.create(data);
      setBranchList(prev => [...prev, { ...res.data, id: res.data._id, name: res.data.name || res.data.branchName }]);
      addToast("Branch created!", "success");
      return res.data;
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  const addBranchArea = useCallback(async (branchId, area) => {
    try {
      const res = await api.branches.addArea(branchId, area);
      setBranchList(prev => prev.map(b =>
        (b.id === branchId || b._id === branchId)
          ? { ...b, areas: res.data.areas, id: res.data._id || branchId }
          : b
      ));
      addToast(`Area "${area}" added!`, "success");
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  const removeBranchArea = useCallback(async (branchId, area) => {
    try {
      const res = await api.branches.removeArea(branchId, area);
      setBranchList(prev => prev.map(b =>
        (b.id === branchId || b._id === branchId)
          ? { ...b, areas: res.data.areas, id: res.data._id || branchId }
          : b
      ));
      addToast(`Area "${area}" removed`, "info");
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  // ── Orders ────────────────────────────────────────────────────────────────
  const fetchOrders = useCallback(async () => {
    if (!currentUser) return;
    try {
      const params = activeBranchId
        ? { branchId: activeBranchId, limit: 200 }
        : { limit: 500 }; // All Branches → more rows across every branch
      const res = await api.orders.getAll(params);
      setOrderList(
        (res.data || []).map((o) => ({ ...o, id: o._id || o.id })),
      );
    } catch (e) {
      console.warn("fetchOrders:", e.message);
    }
  }, [currentUser, activeBranchId]);

  const updateOrderStatus = useCallback(async (id, status) => {
    try {
      const res = await api.orders.updateStatus(id, status);
      setOrderList(prev => prev.map(o => (o.id === id || o._id === id) ? { ...res.data, id: res.data._id } : o));
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  const acceptOrder = useCallback(async (id) => {
    try {
      const res = await api.orders.accept(id);
      const updated = { ...res.data, id: res.data._id || res.data.id || id };
      setOrderList((prev) => {
        const exists = prev.some((o) => o.id === id || o._id === id);
        if (exists) {
          return prev.map((o) =>
            o.id === id || o._id === id ? updated : o,
          );
        }
        return [updated, ...prev];
      });
      addToast(`Order accepted ✓`, "success");
    } catch (e) {
      addToast(e.message, "error");
    }
  }, [addToast]);

  const rejectOrder = useCallback(async (id, reason = "") => {
    try {
      const res = await api.orders.reject(id, reason);
      const updated = { ...res.data, id: res.data._id || res.data.id || id };
      setOrderList((prev) => {
        const exists = prev.some((o) => o.id === id || o._id === id);
        if (exists) {
          return prev.map((o) =>
            o.id === id || o._id === id ? updated : o,
          );
        }
        return [updated, ...prev];
      });
      addToast("Order rejected", "warning");
    } catch (e) {
      addToast(e.message, "error");
    }
  }, [addToast]);

  const incrementCallAttempt = useCallback(async (id) => {
    try {
      const res = await api.orders.logCallAttempt(id);
      const updated = { ...res.data, id: res.data._id || res.data.id || id };
      setOrderList((prev) => {
        const exists = prev.some((o) => o.id === id || o._id === id);
        if (exists) {
          return prev.map((o) =>
            o.id === id || o._id === id ? updated : o,
          );
        }
        return [updated, ...prev];
      });
      addToast("Call attempt logged", "info");
    } catch (e) {
      addToast(e.message, "error");
    }
  }, [addToast]);

  const addOrder = useCallback(async (data) => {
    try {
      const payload = activeBranchId ? { ...data, branchId: activeBranchId } : data;
      const res = await api.orders.create(payload);
      const newOrder = { ...res.data, id: res.data._id };
      setOrderList(prev => [newOrder, ...prev]);
      addToast("New order added!", "success", 4000);
      return newOrder;
    } catch (e) {
      addToast(e.message, "error");
      throw e;
    }
  }, [addToast, activeBranchId]);
  const fetchProducts = async () => {
    if (!currentUser) return;
    try {
      const params = activeBranchId ? { branchId: activeBranchId } : {};
      const res = await api.products.getAll(params);
      setProductList((res.data || []).map(p => ({ ...p, id: p._id || p.id, categoryId: p.categoryId?._id || p.categoryId })));
    } catch (e) { console.warn("fetchProducts:", e.message); }
  };

  const addProduct = useCallback(async (data) => {
    try {
      const payload = activeBranchId ? { ...data, branchId: activeBranchId } : data;
      const res = await api.products.create(payload);
      const p = { ...res.data, id: res.data._id };
      setProductList(prev => [...prev, p]);
      addToast(`"${data.name}" added!`, "success");
      return p;
    } catch (e) { addToast(e.message, "error"); throw e; }
  }, [addToast, activeBranchId]);

  const updateProduct = useCallback(async (id, updates) => {
    try {
      const res = await api.products.update(id, updates);
      setProductList(prev => prev.map(p => (p.id === id || p._id === id) ? { ...res.data, id: res.data._id } : p));
      addToast("Product updated!", "success");
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  const deleteProduct = useCallback(async (id) => {
    try {
      await api.products.delete(id);
      setProductList(prev => prev.filter(p => p.id !== id && p._id !== id));
      addToast("Product deleted", "info");
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  const toggleProductStatus = useCallback(async (id) => {
    try {
      const res = await api.products.toggle(id);
      setProductList(prev => prev.map(p => (p.id === id || p._id === id) ? { ...res.data, id: res.data._id } : p));
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  // ── Categories ────────────────────────────────────────────────────────────
  const fetchCategories = async () => {
    if (!currentUser) return;
    try {
      const params = activeBranchId ? { branchId: activeBranchId } : {};
      const res = await api.categories.getAll(params);
      setCategoryList((res.data || []).map(c => ({ ...c, id: c._id || c.id })));
    } catch (e) { console.warn("fetchCategories:", e.message); }
  };

  const addCategory = useCallback(async (data) => {
    try {
      const payload = activeBranchId ? { ...data, branchId: activeBranchId } : data;
      const res = await api.categories.create(payload);
      const c = { ...res.data, id: res.data._id };
      setCategoryList(prev => [...prev, c]);
      addToast("Category added!", "success");
      return c;
    } catch (e) { addToast(e.message, "error"); throw e; }
  }, [addToast, activeBranchId]);

  const updateCategory = useCallback(async (id, updates) => {
    try {
      const res = await api.categories.update(id, updates);
      setCategoryList(prev => prev.map(c => (c.id === id || c._id === id) ? { ...res.data, id: res.data._id } : c));
      addToast("Category updated!", "success");
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  const deleteCategory = useCallback(async (id) => {
    try {
      await api.categories.delete(id);
      setCategoryList(prev => prev.filter(c => c.id !== id && c._id !== id));
      addToast("Category deleted", "info");
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  // ── Staff ─────────────────────────────────────────────────────────────────
  const fetchStaff = async () => {
    if (!currentUser) return;
    try {
      const res = await api.staff.getAll();
      setUserList(
        (res.data || []).map((u) => ({
          ...u,
          id: u._id || u.id,
          avatar:
            u.avatar ||
            String(u.name || "ST")
              .split(" ")
              .map((n) => n[0])
              .join("")
              .toUpperCase()
              .slice(0, 2),
          color: u.color || "#6366f1",
        })),
      );
    } catch (e) {
      console.warn("fetchStaff:", e.message);
    }
  };

  const extractStaffCredentials = (res) => ({
    tempPassword: res?.tempPassword || res?.credentials?.password || res?.data?.tempPassword || "",
    emailSent: Boolean(res?.emailSent),
    loginUrl: res?.loginUrl || res?.credentials?.loginUrl || `${window.location.origin}/admin`,
    message: res?.message || "",
  });

  const addStaff = useCallback(async (data) => {
    try {
      const res = await api.staff.create(data);
      const u = {
        ...res.data,
        id: res.data._id || res.data.id,
        avatar:
          res.data.avatar ||
          String(data.name || "ST")
            .split(" ")
            .map((n) => n[0])
            .join("")
            .toUpperCase()
            .slice(0, 2),
        color: res.data.color || "#6366f1",
      };
      setUserList((prev) => [u, ...prev.filter((x) => x.id !== u.id)]);
      const creds = extractStaffCredentials(res);
      addToast(res.message || `${data.name} invited!`, creds.emailSent ? "success" : "info");
      return { user: u, ...creds };
    } catch (e) {
      addToast(e.message, "error");
      throw e;
    }
  }, [addToast]);

  const resetStaffPassword = useCallback(async (id, password) => {
    try {
      const res = await api.staff.resetPassword(id, password);
      const creds = extractStaffCredentials(res);
      addToast(res.message || "Password reset.", creds.emailSent ? "success" : "info");
      return creds;
    } catch (e) {
      addToast(e.message, "error");
      throw e;
    }
  }, [addToast]);

  const updateStaff = useCallback(async (id, updates) => {
    try {
      const res = await api.staff.update(id, updates);
      const updated = {
        ...res.data,
        id: res.data._id || id,
        avatar:
          res.data.avatar ||
          String(res.data.name || "ST")
            .split(" ")
            .map((n) => n[0])
            .join("")
            .toUpperCase()
            .slice(0, 2),
        color: res.data.color || "#6366f1",
      };
      setUserList((prev) =>
        prev.map((u) => (u.id === id || u._id === id ? { ...u, ...updated } : u)),
      );
      setCurrentUser((prev) => {
        if (!prev || (String(prev.id) !== String(id) && String(prev._id) !== String(id))) return prev;
        return {
          ...prev,
          name: updated.name ?? prev.name,
          email: updated.email ?? prev.email,
          phone: updated.phone ?? prev.phone,
          avatar: updated.avatar || prev.avatar,
          color: updated.color || prev.color,
        };
      });
      addToast("Staff updated!", "success");
      return updated;
    } catch (e) {
      addToast(e.message, "error");
      throw e;
    }
  }, [addToast]);

  const updateStaffPermissions = useCallback(async (id, permissions) => {
    try {
      const res = await api.staff.updatePermissions(id, permissions);
      setUserList((prev) =>
        prev.map((u) =>
          u.id === id || u._id === id
            ? { ...u, ...res.data, id: res.data._id || id, permissions: res.data.permissions }
            : u,
        ),
      );
      addToast("Permissions updated!", "success");
    } catch (e) {
      addToast(e.message, "error");
      throw e;
    }
  }, [addToast]);

  const removeStaff = useCallback(async (id) => {
    try {
      await api.staff.delete(id);
      setUserList((prev) => prev.filter((u) => u.id !== id && u._id !== id));
      addToast("Staff removed", "info");
    } catch (e) {
      addToast(e.message, "error");
      throw e;
    }
  }, [addToast]);

  // ── Inventory ─────────────────────────────────────────────────────────────
  const fetchInventory = async () => {
    if (!currentUser) return;
    try {
      const params = activeBranchId ? { branchId: activeBranchId } : {};
      const res = await api.inventory.getAll(params);
      setInventoryList((res.data || []).map(i => ({ ...i, id: i._id || i.id })));
    } catch (e) { console.warn("fetchInventory:", e.message); }
  };

  const addInventory = useCallback(async (data) => {
    try {
      const payload = activeBranchId ? { ...data, branchId: activeBranchId } : data;
      const res = await api.inventory.create(payload);
      const item = { ...res.data, id: res.data._id };
      setInventoryList(prev => [...prev, item]);
      addToast("Item added!", "success");
      return item;
    } catch (e) { addToast(e.message, "error"); throw e; }
  }, [addToast, activeBranchId]);

  const updateInventory = useCallback(async (id, updates) => {
    try {
      const res = await api.inventory.update(id, updates);
      setInventoryList(prev => prev.map(i => (i.id === id || i._id === id) ? { ...res.data, id: res.data._id } : i));
      addToast("Inventory updated!", "success");
    } catch (e) { addToast(e.message, "error"); }
  }, [addToast]);

  // ── Notifications ─────────────────────────────────────────────────────────
  const fetchNotifications = async () => {
    if (!currentUser) return;
    try {
      const res = await api.notifications.getAll();
      setNotifList((res.data || []).map(n => ({ ...n, id: n._id || n.id, time: new Date(n.createdAt || n.time) })));
    } catch (e) { /* silent */ }
  };

  const markNotifRead = useCallback(async (id) => {
    try {
      await api.notifications.markRead(id);
      setNotifList(prev => prev.map(n => (n.id === id || n._id === id) ? { ...n, read: true } : n));
    } catch (e) { /* silent */ }
  }, []);

  const markAllNotifRead = useCallback(async () => {
    try {
      await api.notifications.markAllRead();
      setNotifList(prev => prev.map(n => ({ ...n, read: true })));
    } catch (e) { /* silent */ }
  }, []);

  const handleNotifClick = useCallback((notif) => {
    markNotifRead(notif.id);
    if (!notif.navTarget) return;
    if (notif.branchId) setActiveBranchId(notif.branchId);
    if (notif.navParam && notif.navTarget === "orders") {
      setHighlightOrderId(notif.navParam);
      setTimeout(() => setHighlightOrderId(null), 5000);
    }
    setActiveNav(notif.navTarget);
  }, [markNotifRead]);

  const unreadNotifCount = notifList.filter(n => !n.read).length;

  // ── Selectors ─────────────────────────────────────────────────────────────
  const getClientProducts = useCallback((cid) => {
    const targetId = refId(cid || activeClientId);
    return productList.filter(p => refId(p.restaurantId) === targetId || refId(p.clientId) === targetId);
  }, [productList, activeClientId]);

  const getClientBranches = useCallback((cid) => {
    const targetId = refId(cid || activeClientId);
    return branchList.filter(b => refId(b.restaurantId) === targetId || refId(b.clientId) === targetId);
  }, [branchList, activeClientId]);

  const getAccessibleBranches = useCallback(() => {
    if (!currentUser) return [];
    if (currentUser.role === ROLES.SUPER_ADMIN || currentUser.role === "superadmin") return branchList;
    if (currentUser.role === ROLES.CLIENT_ADMIN || currentUser.role === "client_admin")
      return branchList.filter(b => refId(b.restaurantId) === refId(currentUser.restaurantId));
    const allowed = new Set(
      (currentUser.branchIds || []).map((b) => refId(b)).filter(Boolean),
    );
    return branchList.filter((b) => allowed.has(refId(b.id || b._id)));
  }, [currentUser, branchList]);

  const getFilteredOrders = useCallback((extraBranchId) => {
    // undefined → use header activeBranchId
    // null / '' / 'all' → all branches (no client filter)
    const bid =
      extraBranchId === undefined
        ? activeBranchId
        : extraBranchId && extraBranchId !== "all"
          ? extraBranchId
          : null;

    if (!bid) return orderList;

    return orderList.filter((o) => {
      const ob =
        typeof o.branchId === "object"
          ? String(o.branchId?._id || o.branchId?.id || "")
          : String(o.branchId || "");
      return ob === String(bid);
    });
  }, [orderList, activeBranchId]);

  const getPendingConfirmOrders = useCallback(() => {
    return getFilteredOrders()
      .filter((o) => {
        if (o.status === "cancelled" || o.status === "delivered") return false;
        if (
          ["pending_call", "call_done", "no_answer"].includes(o.confirmStatus)
        ) {
          return true;
        }
        return (
          o.status === "pending" &&
          o.paymentMethod === "cod" &&
          ["website", "app", "foodpanda", "careem"].includes(o.source) &&
          (o.confirmStatus == null || o.confirmStatus === "")
        );
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [getFilteredOrders]);

  // ── POS ──────────────────────────────────────────────────────────────────
  const [posTransactions, setPosTransactions] = useState([]);

  const fetchPOSTransactions = useCallback(async (branchId) => {
    if (!currentUser) return;
    try {
      const res = await api.pos.getTransactions(branchId ? { branchId } : {});
      setPosTransactions((res.data || []).map(t => ({ ...t, id: t._id || t.id })));
    } catch (e) { console.warn("fetchPOSTransactions:", e.message); }
  }, [currentUser]);

  // POS sync — real POST /api/admin/pos/sync
  const syncPOSOrder = useCallback(async (branchId, txn) => {
    try {
      const res = await api.pos.sync({
        branchId,
        customerName:  txn.customerName || "Walk-in Customer",
        customerPhone: txn.customerPhone || "",
        items:         txn.items,
        subtotal:      txn.subtotal,
        tax:           txn.tax || 0,
        discount:      txn.discount || 0,
        total:         txn.total,
        paymentMethod: txn.paymentMethod || "pos_cash",
        tableNo:       txn.tableNo || null,
      });
      const newOrder = { ...res.data, id: res.data._id || res.data.id };
      setOrderList((prev) => [newOrder, ...prev]);
      setPosTransactions((prev) => [newOrder, ...prev]);
      setBranchList((prev) =>
        prev.map((b) =>
          b.id === branchId || b._id === branchId
            ? { ...b, posLastSync: new Date().toISOString(), posEnabled: true }
            : b,
        ),
      );
      addToast("POS order synced!", "success");
      return newOrder;
    } catch (e) {
      addToast(e.message || "POS sync failed", "error");
      throw e;
    }
  }, [addToast]);

  const updatePOSSettings = useCallback(async (branchId, settings) => {
    try {
      const res = await api.pos.updateSettings(branchId, settings);
      const updated = { ...res.data, id: res.data._id || res.data.id || branchId };
      setBranchList((prev) =>
        prev.map((b) => (b.id === branchId || b._id === branchId ? { ...b, ...updated } : b)),
      );
      addToast(res.message || "POS settings saved", "success");
      return updated;
    } catch (e) {
      addToast(e.message || "Failed to update POS settings", "error");
      throw e;
    }
  }, [addToast]);

  // ── Context value ──────────────────────────────────────────────────────────
  const value = {
    // Auth
    currentUser, login, logout, hasPermission, authLoading, loading,

    // Data
    branchList, productList, orderList, userList, inventoryList,
    notifList, categoryList, dashStats,

    // Refresh methods
    fetchBranches, fetchOrders, fetchProducts, fetchCategories,
    fetchInventory, fetchNotifications, fetchStaff, loadAll,

    // UI
    activeBranchId, setActiveBranchId,
    activeClientId, setActiveClientId,
    activeNav, setActiveNav, navigateTo,
    sidebarCollapsed, setSidebarCollapsed,
    mobileMenuOpen, setMobileMenuOpen, openMobileMenu, closeMobileMenu,
    theme, toggleTheme,
    toasts, addToast, removeToast,
    highlightOrderId, setHighlightOrderId,

    // Notifications
    handleNotifClick, markNotifRead, markAllNotifRead, unreadNotifCount,

    // Orders
    updateOrderStatus, acceptOrder, rejectOrder, incrementCallAttempt, addOrder,
    syncPOSOrder, updatePOSSettings,
    getPendingConfirmOrders, getFilteredOrders,

    // Products
    addProduct, updateProduct, deleteProduct, toggleProductStatus,

    // Categories
    addCategory, updateCategory, deleteCategory,

    // Branches
    updateBranch, addBranch, addBranchArea, removeBranchArea,

    // Staff
    addStaff, updateStaff, removeStaff, updateStaffPermissions, resetStaffPassword,

    // Inventory
    updateInventory, addInventory,

    // Selectors
    getClientProducts, getClientBranches, getAccessibleBranches,

    // Clients stub (for super admin pages — fetch separately if needed)
    clients: [],
    posTransList: posTransactions,
    getPOSTransactions: (branchId) => {
      if (!branchId) return posTransactions;
      const id = String(branchId);
      return posTransactions.filter((t) => {
        const raw = t.branchId;
        const tid =
          typeof raw === "object" && raw
            ? String(raw._id || raw.id || "")
            : String(raw || "");
        return tid === id;
      });
    },
    fetchPOSTransactions,
    getRoleActions: (role) => {
      const p = PERMISSIONS[role];
      if (!p) return [];
      if (p.actions?.includes("*")) return ["*"];
      return p.actions || [];
    },
    getRolePages: (role) => {
      const p = PERMISSIONS[role];
      if (!p) return [];
      if (p.pages?.includes("*")) return ["*"];
      return p.pages || [];
    },
    getMyActions: () => {
      if (!currentUser) return [];
      const p = PERMISSIONS[currentUser.role];
      if (!p) return currentUser.permissions || [];
      if (p.actions?.includes("*")) return ["*"];
      return [...(p.actions || []), ...(currentUser.permissions || [])];
    },
  };

  if (authLoading) {
    return (
      <div style={{ display:"flex", alignItems:"center", justifyContent:"center", height:"100vh", background:"#0f0f0f", color:"#fff", fontSize:"1rem" }}>
        Loading RestaurantOS...
      </div>
    );
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
};
