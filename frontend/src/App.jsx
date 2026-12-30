import React, { useCallback, useEffect, useMemo, useState } from "react";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

const ROLE_PERMISSIONS = {
  admin: {
    label: "Admin",
    canViewSummary: true,
    canManageCatalog: true,
    canManageSuppliers: true,
    canDeleteSuppliers: true,
    canManageInventory: true,
    canDeleteInventory: true,
    canCreateOrder: true,
    canApproveOrder: true,
    canReceiveOrder: true,
    description: "Full access to catalog, suppliers, inventory, and all purchase-order approvals."
  },
  inventory_manager: {
    label: "Inventory Manager",
    canViewSummary: true,
    canManageCatalog: false,
    canManageSuppliers: false,
    canDeleteSuppliers: false,
    canManageInventory: true,
    canDeleteInventory: false,
    canCreateOrder: false,
    canApproveOrder: false,
    canReceiveOrder: true,
    description: "Manage stock levels, view location summaries, and receive ordered purchase orders."
  },
  purchasing_staff: {
    label: "Purchasing Staff",
    canViewSummary: false,
    canManageCatalog: false,
    canManageSuppliers: true,
    canDeleteSuppliers: false,
    canManageInventory: false,
    canDeleteInventory: false,
    canCreateOrder: true,
    canApproveOrder: false,
    canReceiveOrder: false,
    description: "Manage suppliers and create, submit, or mark approved purchase orders as ordered."
  }
};

export default function App() {
  const [authMode, setAuthMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("admin@example.com");
  const [password, setPassword] = useState("Password123");
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState("overview");

  const [summary, setSummary] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [products, setProducts] = useState([]);
  const [locations, setLocations] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [orders, setOrders] = useState([]);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const [productForm, setProductForm] = useState({ name: "", sku: "", category: "", price: "", lowStockThreshold: "10" });
  const [locationForm, setLocationForm] = useState({ name: "", city: "", address: "" });
  const [supplierForm, setSupplierForm] = useState({ name: "", email: "", phone: "", address: "" });
  const [invForm, setInvForm] = useState({ product: "", location: "", quantity: "0" });
  const [poForm, setPoForm] = useState({ supplier: "", location: "", product: "", quantity: "10", unitPrice: "1000", status: "pending" });

  const perms = useMemo(() => ROLE_PERMISSIONS[user?.role] || null, [user?.role]);

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    setToken("");
    setUser(null);
    setSummary([]);
    setAlerts([]);
    setProducts([]);
    setLocations([]);
    setSuppliers([]);
    setInventory([]);
    setOrders([]);
    setError("");
    setNotice("");
  }, []);

  const apiFetch = useCallback(async (path, options = {}) => {
    const res = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {})
      }
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && token) {
      logout();
      throw new Error("Session expired. Please sign in again.");
    }
    if (!res.ok) throw new Error(data.message || `Request failed (${res.status})`);
    return data;
  }, [token, logout]);

  const loadAll = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const meRes = await apiFetch("/auth/me");
      const currentUser = meRes.data;
      setUser(currentUser);
      const rolePerms = ROLE_PERMISSIONS[currentUser.role] || {};

      const requests = [
        apiFetch("/alerts/low-stock"),
        apiFetch("/products"),
        apiFetch("/locations"),
        apiFetch("/suppliers"),
        apiFetch("/inventory"),
        apiFetch("/purchase-orders")
      ];
      if (rolePerms.canViewSummary) {
        requests.push(apiFetch("/inventory/summary"));
      }

      const results = await Promise.all(requests);
      setAlerts(results[0].data);
      setProducts(results[1].data);
      setLocations(results[2].data);
      setSuppliers(results[3].data);
      setInventory(results[4].data);
      setOrders(results[5].data);
      setSummary(rolePerms.canViewSummary ? results[6].data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, apiFetch]);

  useEffect(() => {
    if (token) loadAll();
  }, [token, loadAll]);

  async function handleAuth(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      if (authMode === "register") {
        const res = await fetch(`${API}/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "Registration failed");
        setAuthMode("login");
        setNotice("Account created with role purchasing_staff. You can sign in now.");
        return;
      }

      const res = await fetch(`${API}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Login failed");
      localStorage.setItem("token", data.token);
      setToken(data.token);
      setUser(data.data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function runAction(fn, okMessage) {
    setError("");
    setNotice("");
    try {
      await fn();
      if (okMessage) setNotice(okMessage);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  function submitProduct(e) {
    e.preventDefault();
    runAction(async () => {
      await apiFetch("/products", {
        method: "POST",
        body: JSON.stringify({
          ...productForm,
          price: Number(productForm.price),
          lowStockThreshold: Number(productForm.lowStockThreshold || 10)
        })
      });
      setProductForm({ name: "", sku: "", category: "", price: "", lowStockThreshold: "10" });
    }, "Product created.");
  }

  function submitLocation(e) {
    e.preventDefault();
    runAction(async () => {
      await apiFetch("/locations", { method: "POST", body: JSON.stringify(locationForm) });
      setLocationForm({ name: "", city: "", address: "" });
    }, "Location created.");
  }

  function submitSupplier(e) {
    e.preventDefault();
    runAction(async () => {
      await apiFetch("/suppliers", { method: "POST", body: JSON.stringify(supplierForm) });
      setSupplierForm({ name: "", email: "", phone: "", address: "" });
    }, "Supplier created.");
  }

  function submitInventory(e) {
    e.preventDefault();
    runAction(async () => {
      await apiFetch("/inventory", {
        method: "POST",
        body: JSON.stringify({
          product: invForm.product,
          location: invForm.location,
          quantity: Number(invForm.quantity)
        })
      });
      setInvForm({ product: "", location: "", quantity: "0" });
    }, "Inventory updated and low-stock alerts checked.");
  }

  function submitPO(e) {
    e.preventDefault();
    runAction(async () => {
      await apiFetch("/purchase-orders", {
        method: "POST",
        body: JSON.stringify({
          supplier: poForm.supplier,
          location: poForm.location,
          status: poForm.status,
          items: [{
            product: poForm.product,
            quantity: Number(poForm.quantity),
            unitPrice: Number(poForm.unitPrice)
          }]
        })
      });
      setPoForm({ supplier: "", location: "", product: "", quantity: "10", unitPrice: "1000", status: "pending" });
    }, "Purchase order created.");
  }

  function transitionPO(id, action, label) {
    runAction(async () => {
      await apiFetch(`/purchase-orders/${id}/${action}`, { method: "PATCH" });
    }, label);
  }

  if (!token) {
    return (
      <main className="login">
        <form onSubmit={handleAuth} className="panel">
          <div className="eyebrow">ETHNICWEAR / OPERATIONS</div>
          <h1>Inventory workspace</h1>
          <p>{authMode === "login" ? "Sign in to manage stock and supplier orders." : "Public registration creates a purchasing_staff account."}</p>
          {authMode === "register" && (
            <label>Name<input value={name} onChange={e => setName(e.target.value)} required placeholder="Full name" /></label>
          )}
          <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8} /></label>
          <button type="submit">{authMode === "login" ? "Sign in" : "Create account"}</button>
          <button
            type="button"
            className="ghost"
            onClick={() => { setAuthMode(authMode === "login" ? "register" : "login"); setError(""); setNotice(""); }}
          >
            {authMode === "login" ? "Need an account? Register" : "Already have an account? Sign in"}
          </button>
          {error && <small className="error">{error}</small>}
          {notice && <small className="success">{notice}</small>}
          <small>Roles enforced on API and UI: <code>admin</code>, <code>inventory_manager</code>, <code>purchasing_staff</code>.</small>
        </form>
      </main>
    );
  }

  const totalUnits = summary.reduce((n, x) => n + x.totalUnits, 0);

  return (
    <main>
      <header>
        <div>
          <div className="eyebrow">ETHNICWEAR / OPERATIONS</div>
          <h1>Inventory overview</h1>
          <p>{perms?.description || "Stock across locations, supplier operations and alerts."}</p>
        </div>
        <div className="user">
          <span className={`badge role-${user?.role}`}>{user?.name} · {perms?.label || user?.role}</span>
          <button className="ghost" onClick={logout}>Sign out</button>
        </div>
      </header>

      <nav className="tabs">
        <button className={tab === "overview" ? "active" : "ghost"} onClick={() => setTab("overview")}>Overview</button>
        <button className={tab === "catalog" ? "active" : "ghost"} onClick={() => setTab("catalog")}>Catalog &amp; Stock</button>
        <button className={tab === "orders" ? "active" : "ghost"} onClick={() => setTab("orders")}>Purchase Orders ({orders.length})</button>
        <button className="ghost pushRight" onClick={loadAll} disabled={loading}>{loading ? "Refreshing..." : "Refresh"}</button>
      </nav>

      {error && <div className="banner errorBg">{error}</div>}
      {notice && <div className="banner successBg">{notice}</div>}

      {tab === "overview" && (
        <>
          <section className="cards">
            <article>
              <span>Locations tracked</span>
              <strong>{perms?.canViewSummary ? summary.length : locations.length}</strong>
            </article>
            <article>
              <span>Units in stock</span>
              <strong>{perms?.canViewSummary ? totalUnits : "Restricted"}</strong>
            </article>
            <article>
              <span>Active low-stock alerts</span>
              <strong>{alerts.length}</strong>
            </article>
          </section>

          <section className="panel">
            <div className="sectionHead">
              <h2>Stock by location</h2>
              <span className="pill">{perms?.canViewSummary ? "Admin / Inventory Manager" : "Restricted for your role"}</span>
            </div>
            {perms?.canViewSummary ? (
              <table>
                <thead><tr><th>Location</th><th>City</th><th>Units</th><th>Product records</th></tr></thead>
                <tbody>
                  {summary.map(x => (
                    <tr key={x.locationId}>
                      <td>{x.locationName}</td>
                      <td>{x.city}</td>
                      <td>{x.totalUnits}</td>
                      <td>{x.productCount}</td>
                    </tr>
                  ))}
                  {!summary.length && <tr><td colSpan="4">No stock data yet.</td></tr>}
                </tbody>
              </table>
            ) : (
              <p className="restricted">Your role (<strong>{user?.role}</strong>) does not have permission to view location aggregation summaries. This is enforced on both the UI and <code>GET /api/inventory/summary</code> (403).</p>
            )}
          </section>

          <section className="panel">
            <h2>Low-stock alerts</h2>
            <table>
              <thead><tr><th>Product</th><th>Location</th><th>Current</th><th>Threshold</th></tr></thead>
              <tbody>
                {alerts.map(x => (
                  <tr key={x._id}>
                    <td>{x.product?.name}</td>
                    <td>{x.location?.name}</td>
                    <td className="error">{x.quantity}</td>
                    <td>{x.threshold}</td>
                  </tr>
                ))}
                {!alerts.length && <tr><td colSpan="4">No active low-stock alerts.</td></tr>}
              </tbody>
            </table>
          </section>
        </>
      )}

      {tab === "catalog" && (
        <>
          <section className="panel">
            <div className="sectionHead">
              <h2>Products ({products.length})</h2>
              <span className="pill">{perms?.canManageCatalog ? "Create / Delete enabled" : "Read-only for your role"}</span>
            </div>
            {perms?.canManageCatalog && (
              <form className="inlineForm" onSubmit={submitProduct}>
                <input placeholder="Name" value={productForm.name} onChange={e => setProductForm({ ...productForm, name: e.target.value })} required />
                <input placeholder="SKU" value={productForm.sku} onChange={e => setProductForm({ ...productForm, sku: e.target.value })} required />
                <input placeholder="Category" value={productForm.category} onChange={e => setProductForm({ ...productForm, category: e.target.value })} required />
                <input placeholder="Price" type="number" min="0" value={productForm.price} onChange={e => setProductForm({ ...productForm, price: e.target.value })} required />
                <input placeholder="Threshold" type="number" min="0" value={productForm.lowStockThreshold} onChange={e => setProductForm({ ...productForm, lowStockThreshold: e.target.value })} />
                <button type="submit">Add product</button>
              </form>
            )}
            <table>
              <thead><tr><th>Name</th><th>SKU</th><th>Category</th><th>Price</th><th>Threshold</th>{perms?.canManageCatalog && <th>Action</th>}</tr></thead>
              <tbody>
                {products.map(p => (
                  <tr key={p._id}>
                    <td>{p.name}</td><td>{p.sku}</td><td>{p.category}</td><td>{p.price}</td><td>{p.lowStockThreshold}</td>
                    {perms?.canManageCatalog && (
                      <td><button className="danger sm" onClick={() => runAction(() => apiFetch(`/products/${p._id}`, { method: "DELETE" }), "Product deleted.")}>Delete</button></td>
                    )}
                  </tr>
                ))}
                {!products.length && <tr><td colSpan={perms?.canManageCatalog ? 6 : 5}>No products yet.</td></tr>}
              </tbody>
            </table>
          </section>

          <section className="panel">
            <div className="sectionHead">
              <h2>Locations ({locations.length})</h2>
              <span className="pill">{perms?.canManageCatalog ? "Create / Delete enabled" : "Read-only for your role"}</span>
            </div>
            {perms?.canManageCatalog && (
              <form className="inlineForm" onSubmit={submitLocation}>
                <input placeholder="Name" value={locationForm.name} onChange={e => setLocationForm({ ...locationForm, name: e.target.value })} required />
                <input placeholder="City" value={locationForm.city} onChange={e => setLocationForm({ ...locationForm, city: e.target.value })} required />
                <input placeholder="Address" value={locationForm.address} onChange={e => setLocationForm({ ...locationForm, address: e.target.value })} />
                <button type="submit">Add location</button>
              </form>
            )}
            <table>
              <thead><tr><th>Name</th><th>City</th><th>Address</th>{perms?.canManageCatalog && <th>Action</th>}</tr></thead>
              <tbody>
                {locations.map(l => (
                  <tr key={l._id}>
                    <td>{l.name}</td><td>{l.city}</td><td>{l.address}</td>
                    {perms?.canManageCatalog && (
                      <td><button className="danger sm" onClick={() => runAction(() => apiFetch(`/locations/${l._id}`, { method: "DELETE" }), "Location deleted.")}>Delete</button></td>
                    )}
                  </tr>
                ))}
                {!locations.length && <tr><td colSpan={perms?.canManageCatalog ? 4 : 3}>No locations yet.</td></tr>}
              </tbody>
            </table>
          </section>

          <section className="panel">
            <div className="sectionHead">
              <h2>Suppliers ({suppliers.length})</h2>
              <span className="pill">{perms?.canManageSuppliers ? "Create enabled" : "Read-only for your role"}</span>
            </div>
            {perms?.canManageSuppliers && (
              <form className="inlineForm" onSubmit={submitSupplier}>
                <input placeholder="Name" value={supplierForm.name} onChange={e => setSupplierForm({ ...supplierForm, name: e.target.value })} required />
                <input placeholder="Email" type="email" value={supplierForm.email} onChange={e => setSupplierForm({ ...supplierForm, email: e.target.value })} />
                <input placeholder="Phone" value={supplierForm.phone} onChange={e => setSupplierForm({ ...supplierForm, phone: e.target.value })} />
                <input placeholder="Address" value={supplierForm.address} onChange={e => setSupplierForm({ ...supplierForm, address: e.target.value })} />
                <button type="submit">Add supplier</button>
              </form>
            )}
            <table>
              <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Address</th>{perms?.canDeleteSuppliers && <th>Action</th>}</tr></thead>
              <tbody>
                {suppliers.map(s => (
                  <tr key={s._id}>
                    <td>{s.name}</td><td>{s.email}</td><td>{s.phone}</td><td>{s.address}</td>
                    {perms?.canDeleteSuppliers && (
                      <td><button className="danger sm" onClick={() => runAction(() => apiFetch(`/suppliers/${s._id}`, { method: "DELETE" }), "Supplier deleted.")}>Delete</button></td>
                    )}
                  </tr>
                ))}
                {!suppliers.length && <tr><td colSpan={perms?.canDeleteSuppliers ? 5 : 4}>No suppliers yet.</td></tr>}
              </tbody>
            </table>
          </section>

          <section className="panel">
            <div className="sectionHead">
              <h2>Inventory ({inventory.length})</h2>
              <span className="pill">{perms?.canManageInventory ? "Update enabled" : "Read-only for your role"}</span>
            </div>
            {perms?.canManageInventory && (
              <form className="inlineForm" onSubmit={submitInventory}>
                <select value={invForm.product} onChange={e => setInvForm({ ...invForm, product: e.target.value })} required>
                  <option value="">Select product</option>
                  {products.map(p => <option key={p._id} value={p._id}>{p.name} ({p.sku})</option>)}
                </select>
                <select value={invForm.location} onChange={e => setInvForm({ ...invForm, location: e.target.value })} required>
                  <option value="">Select location</option>
                  {locations.map(l => <option key={l._id} value={l._id}>{l.name}</option>)}
                </select>
                <input placeholder="Qty" type="number" min="0" value={invForm.quantity} onChange={e => setInvForm({ ...invForm, quantity: e.target.value })} required />
                <button type="submit">Set stock</button>
              </form>
            )}
            <table>
              <thead><tr><th>Product</th><th>SKU</th><th>Location</th><th>Quantity</th>{perms?.canDeleteInventory && <th>Action</th>}</tr></thead>
              <tbody>
                {inventory.map(row => (
                  <tr key={row._id}>
                    <td>{row.product?.name}</td>
                    <td>{row.product?.sku}</td>
                    <td>{row.location?.name}</td>
                    <td>{row.quantity}</td>
                    {perms?.canDeleteInventory && (
                      <td><button className="danger sm" onClick={() => runAction(() => apiFetch(`/inventory/${row._id}`, { method: "DELETE" }), "Inventory record deleted.")}>Delete</button></td>
                    )}
                  </tr>
                ))}
                {!inventory.length && <tr><td colSpan={perms?.canDeleteInventory ? 5 : 4}>No inventory records yet.</td></tr>}
              </tbody>
            </table>
          </section>
        </>
      )}

      {tab === "orders" && (
        <section className="panel">
          <div className="sectionHead">
            <h2>Purchase orders ({orders.length})</h2>
            <span className="pill">
              {user?.role === "admin" ? "Create · Approve · Order · Receive · Cancel"
                : user?.role === "purchasing_staff" ? "Create · Submit · Order"
                : "Receive ordered POs"}
            </span>
          </div>

          {perms?.canCreateOrder && (
            <form className="inlineForm" onSubmit={submitPO}>
              <select value={poForm.supplier} onChange={e => setPoForm({ ...poForm, supplier: e.target.value })} required>
                <option value="">Supplier</option>
                {suppliers.map(s => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
              <select value={poForm.location} onChange={e => setPoForm({ ...poForm, location: e.target.value })} required>
                <option value="">Location</option>
                {locations.map(l => <option key={l._id} value={l._id}>{l.name}</option>)}
              </select>
              <select value={poForm.product} onChange={e => setPoForm({ ...poForm, product: e.target.value })} required>
                <option value="">Product</option>
                {products.map(p => <option key={p._id} value={p._id}>{p.name} ({p.sku})</option>)}
              </select>
              <input placeholder="Qty" type="number" min="1" value={poForm.quantity} onChange={e => setPoForm({ ...poForm, quantity: e.target.value })} required />
              <input placeholder="Unit price" type="number" min="0" value={poForm.unitPrice} onChange={e => setPoForm({ ...poForm, unitPrice: e.target.value })} required />
              <select value={poForm.status} onChange={e => setPoForm({ ...poForm, status: e.target.value })}>
                <option value="pending">pending</option>
                <option value="draft">draft</option>
              </select>
              <button type="submit">Create PO</button>
            </form>
          )}

          <table>
            <thead>
              <tr>
                <th>Supplier</th>
                <th>Location</th>
                <th>Items</th>
                <th>Status</th>
                <th>Created by</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.map(po => {
                const canSubmit = perms?.canCreateOrder && po.status === "draft";
                const canApprove = perms?.canApproveOrder && po.status === "pending";
                const canOrder = perms?.canCreateOrder && po.status === "approved";
                const canReceive = perms?.canReceiveOrder && po.status === "ordered";
                const canCancel = perms?.canApproveOrder && ["draft", "pending", "approved", "ordered"].includes(po.status);
                const hasAnyAction = canSubmit || canApprove || canOrder || canReceive || canCancel;
                return (
                  <tr key={po._id}>
                    <td>{po.supplier?.name || "—"}</td>
                    <td>{po.location?.name || "—"}</td>
                    <td>{po.items?.map(i => `${i.product?.sku || "item"} × ${i.quantity}`).join(", ")}</td>
                    <td><span className={`status status-${po.status}`}>{po.status}</span></td>
                    <td>{po.createdBy?.name || "—"}</td>
                    <td className="actions">
                      {canSubmit && <button className="sm" onClick={() => transitionPO(po._id, "submit", "Purchase order submitted.")}>Submit</button>}
                      {canApprove && <button className="sm" onClick={() => transitionPO(po._id, "approve", "Purchase order approved.")}>Approve</button>}
                      {canOrder && <button className="sm" onClick={() => transitionPO(po._id, "order", "Purchase order marked as ordered.")}>Mark ordered</button>}
                      {canReceive && <button className="sm" onClick={() => transitionPO(po._id, "receive", "Purchase order received and stock updated.")}>Receive</button>}
                      {canCancel && <button className="danger sm" onClick={() => transitionPO(po._id, "cancel", "Purchase order cancelled.")}>Cancel</button>}
                      {!hasAnyAction && <span className="muted">No actions available</span>}
                    </td>
                  </tr>
                );
              })}
              {!orders.length && <tr><td colSpan="6">No purchase orders yet.</td></tr>}
            </tbody>
          </table>
        </section>
      )}

      <p className="note">Role-based access (<code>admin</code>, <code>inventory_manager</code>, <code>purchasing_staff</code>) is enforced on both the Express API and this React UI.</p>
    </main>
  );
}
