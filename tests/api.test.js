const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const request = require("supertest");
const app = require("../app");
const User = require("../models/User");
const Product = require("../models/Product");
const Location = require("../models/Location");
const Supplier = require("../models/Supplier");
const Inventory = require("../models/Inventory");
const PurchaseOrder = require("../models/PurchaseOrder");
const LowStockAlert = require("../models/LowStockAlert");
const { checkLowStock } = require("../jobs/lowStockJob");

const TEST_URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/inventory_supplier_api_test";

async function loginAs(email, password) {
  const res = await request(app).post("/api/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.token;
}

describe("Inventory & Supplier API integration tests", () => {
  let adminToken;
  let managerToken;
  let staffToken;
  let saree;
  let kurta;
  let ahmedabad;
  let surat;
  let supplier;

  beforeAll(async () => {
    await mongoose.connect(TEST_URI);
    await mongoose.connection.dropDatabase();

    const hash = await bcrypt.hash("Password123", 10);
    await User.create([
      { name: "Admin User", email: "admin@test.com", password: hash, role: "admin" },
      { name: "Inventory Manager", email: "manager@test.com", password: hash, role: "inventory_manager" },
      { name: "Purchasing Staff", email: "staff@test.com", password: hash, role: "purchasing_staff" }
    ]);

    adminToken = await loginAs("admin@test.com", "Password123");
    managerToken = await loginAs("manager@test.com", "Password123");
    staffToken = await loginAs("staff@test.com", "Password123");
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  describe("Auth & JWT", () => {
    test("public registration always assigns purchasing_staff even if admin role is passed", async () => {
      const res = await request(app)
        .post("/api/auth/register")
        .send({ name: "New User", email: "newuser@test.com", password: "Password123", role: "admin" });
      expect(res.status).toBe(201);
      expect(res.body.data.role).toBe("purchasing_staff");
    });

    test("duplicate email returns 409 and short password returns 400", async () => {
      const dup = await request(app)
        .post("/api/auth/register")
        .send({ name: "Dup User", email: "newuser@test.com", password: "Password123" });
      expect(dup.status).toBe(409);

      const weak = await request(app)
        .post("/api/auth/register")
        .send({ name: "Weak User", email: "weak@test.com", password: "short" });
      expect(weak.status).toBe(400);
    });

    test("invalid credentials return 401 and protected routes require valid JWT", async () => {
      const badLogin = await request(app)
        .post("/api/auth/login")
        .send({ email: "admin@test.com", password: "WrongPassword" });
      expect(badLogin.status).toBe(401);

      const noToken = await request(app).get("/api/auth/me");
      expect(noToken.status).toBe(401);

      const badToken = await request(app)
        .get("/api/auth/me")
        .set("Authorization", "Bearer not-a-real-jwt");
      expect(badToken.status).toBe(401);

      const okMe = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${adminToken}`);
      expect(okMe.status).toBe(200);
      expect(okMe.body.data.role).toBe("admin");
    });
  });

  describe("Catalog, RBAC & centralised error handling", () => {
    test("admin can create products and locations; other roles get 403", async () => {
      const productPayload = { name: "Silk Saree", sku: "SAR100", category: "Saree", price: 2500, lowStockThreshold: 10 };

      expect(
        (await request(app).post("/api/products").set("Authorization", `Bearer ${managerToken}`).send(productPayload)).status
      ).toBe(403);
      expect(
        (await request(app).post("/api/products").set("Authorization", `Bearer ${staffToken}`).send(productPayload)).status
      ).toBe(403);

      const p1 = await request(app).post("/api/products").set("Authorization", `Bearer ${adminToken}`).send(productPayload);
      expect(p1.status).toBe(201);
      saree = p1.body.data;

      const p2 = await request(app)
        .post("/api/products")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ name: "Cotton Kurta", sku: "KUR100", category: "Kurta", price: 1500, lowStockThreshold: 5 });
      expect(p2.status).toBe(201);
      kurta = p2.body.data;

      const dupSku = await request(app).post("/api/products").set("Authorization", `Bearer ${adminToken}`).send(productPayload);
      expect(dupSku.status).toBe(409);

      const badProduct = await request(app)
        .post("/api/products")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ name: "Missing SKU", category: "Saree", price: -10 });
      expect(badProduct.status).toBe(400);

      const invalidId = await request(app)
        .put("/api/products/not-an-object-id")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ price: 3000 });
      expect(invalidId.status).toBe(400);

      expect(
        (await request(app).post("/api/locations").set("Authorization", `Bearer ${staffToken}`).send({ name: "Denied", city: "Pune" })).status
      ).toBe(403);

      const l1 = await request(app).post("/api/locations").set("Authorization", `Bearer ${adminToken}`).send({ name: "Ahmedabad WH", city: "Ahmedabad" });
      const l2 = await request(app).post("/api/locations").set("Authorization", `Bearer ${adminToken}`).send({ name: "Surat Hub", city: "Surat" });
      expect(l1.status).toBe(201);
      expect(l2.status).toBe(201);
      ahmedabad = l1.body.data;
      surat = l2.body.data;
    });

    test("purchasing_staff and admin can manage suppliers; inventory_manager gets 403; only admin can delete", async () => {
      const denied = await request(app)
        .post("/api/suppliers")
        .set("Authorization", `Bearer ${managerToken}`)
        .send({ name: "Blocked Supplier" });
      expect(denied.status).toBe(403);

      const created = await request(app)
        .post("/api/suppliers")
        .set("Authorization", `Bearer ${staffToken}`)
        .send({ name: "Shree Textiles", email: "supplier@test.com", phone: "9876543210" });
      expect(created.status).toBe(201);
      supplier = created.body.data;

      const deleteDenied = await request(app)
        .delete(`/api/suppliers/${supplier._id}`)
        .set("Authorization", `Bearer ${staffToken}`);
      expect(deleteDenied.status).toBe(403);
    });
  });

  describe("Inventory & aggregation summary", () => {
    test("admin/inventory_manager can upsert stock and view location aggregation; purchasing_staff gets 403", async () => {
      expect(
        (await request(app).post("/api/inventory").set("Authorization", `Bearer ${staffToken}`).send({ product: saree._id, location: ahmedabad._id, quantity: 4 })).status
      ).toBe(403);
      expect(
        (await request(app).get("/api/inventory/summary").set("Authorization", `Bearer ${staffToken}`)).status
      ).toBe(403);

      const i1 = await request(app)
        .post("/api/inventory")
        .set("Authorization", `Bearer ${managerToken}`)
        .send({ product: saree._id, location: ahmedabad._id, quantity: 4 });
      const i2 = await request(app)
        .post("/api/inventory")
        .set("Authorization", `Bearer ${managerToken}`)
        .send({ product: kurta._id, location: ahmedabad._id, quantity: 10 });
      const i3 = await request(app)
        .post("/api/inventory")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ product: saree._id, location: surat._id, quantity: 20 });

      expect(i1.status).toBe(201);
      expect(i2.status).toBe(201);
      expect(i3.status).toBe(201);

      const summary = await request(app).get("/api/inventory/summary").set("Authorization", `Bearer ${managerToken}`);
      expect(summary.status).toBe(200);
      expect(summary.body.data).toEqual([
        expect.objectContaining({ locationName: "Ahmedabad WH", city: "Ahmedabad", totalUnits: 14, productCount: 2 }),
        expect.objectContaining({ locationName: "Surat Hub", city: "Surat", totalUnits: 20, productCount: 1 })
      ]);

      const alerts = await request(app).get("/api/alerts/low-stock").set("Authorization", `Bearer ${staffToken}`);
      expect(alerts.status).toBe(200);
      expect(alerts.body.data).toHaveLength(1);
      expect(alerts.body.data[0].quantity).toBe(4);
      expect(alerts.body.data[0].threshold).toBe(10);
    });
  });

  describe("Purchase order lifecycle & low-stock alert resolution", () => {
    test("validates PO items and enforces strict lifecycle + role checks", async () => {
      const invalidItem = await request(app)
        .post("/api/purchase-orders")
        .set("Authorization", `Bearer ${staffToken}`)
        .send({ supplier: supplier._id, location: ahmedabad._id, items: [{ product: saree._id, quantity: 0, unitPrice: -5 }] });
      expect(invalidItem.status).toBe(400);

      const missingQty = await request(app)
        .post("/api/purchase-orders")
        .set("Authorization", `Bearer ${staffToken}`)
        .send({ supplier: supplier._id, location: ahmedabad._id, items: [{ product: saree._id, unitPrice: 100 }] });
      expect(missingQty.status).toBe(400);

      expect(
        (await request(app).post("/api/purchase-orders").set("Authorization", `Bearer ${managerToken}`).send({
          supplier: supplier._id,
          location: ahmedabad._id,
          items: [{ product: saree._id, quantity: 10, unitPrice: 2000 }]
        })).status
      ).toBe(403);

      // Start as draft to test full draft -> pending -> approved -> ordered -> received flow
      const created = await request(app)
        .post("/api/purchase-orders")
        .set("Authorization", `Bearer ${staffToken}`)
        .send({
          supplier: supplier._id,
          location: ahmedabad._id,
          status: "draft",
          items: [{ product: saree._id, quantity: 12, unitPrice: 2000 }]
        });
      expect(created.status).toBe(201);
      expect(created.body.data.status).toBe("draft");
      const poId = created.body.data._id;

      // Cannot approve a draft PO directly
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/approve`).set("Authorization", `Bearer ${adminToken}`)).status
      ).toBe(409);

      // Submit draft -> pending (staff allowed, manager denied)
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/submit`).set("Authorization", `Bearer ${managerToken}`)).status
      ).toBe(403);
      const submitted = await request(app).patch(`/api/purchase-orders/${poId}/submit`).set("Authorization", `Bearer ${staffToken}`);
      expect(submitted.status).toBe(200);
      expect(submitted.body.data.status).toBe("pending");

      // Cannot order before approval
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/order`).set("Authorization", `Bearer ${staffToken}`)).status
      ).toBe(409);

      // Only admin can approve
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/approve`).set("Authorization", `Bearer ${staffToken}`)).status
      ).toBe(403);
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/approve`).set("Authorization", `Bearer ${managerToken}`)).status
      ).toBe(403);
      const approved = await request(app).patch(`/api/purchase-orders/${poId}/approve`).set("Authorization", `Bearer ${adminToken}`);
      expect(approved.status).toBe(200);
      expect(approved.body.data.status).toBe("approved");

      // Cannot double-approve
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/approve`).set("Authorization", `Bearer ${adminToken}`)).status
      ).toBe(409);

      // Cannot receive before ordered
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/receive`).set("Authorization", `Bearer ${managerToken}`)).status
      ).toBe(409);

      // Mark ordered (staff allowed, manager denied)
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/order`).set("Authorization", `Bearer ${managerToken}`)).status
      ).toBe(403);
      const ordered = await request(app).patch(`/api/purchase-orders/${poId}/order`).set("Authorization", `Bearer ${staffToken}`);
      expect(ordered.status).toBe(200);
      expect(ordered.body.data.status).toBe("ordered");

      // Cannot double-order
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/order`).set("Authorization", `Bearer ${staffToken}`)).status
      ).toBe(409);

      // Receive (staff denied, manager allowed)
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/receive`).set("Authorization", `Bearer ${staffToken}`)).status
      ).toBe(403);
      const received = await request(app).patch(`/api/purchase-orders/${poId}/receive`).set("Authorization", `Bearer ${managerToken}`);
      expect(received.status).toBe(200);
      expect(received.body.data.status).toBe("received");
      expect(received.body.data.receivedAt).toBeTruthy();

      // Cannot double-receive or cancel after received
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/receive`).set("Authorization", `Bearer ${adminToken}`)).status
      ).toBe(409);
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/cancel`).set("Authorization", `Bearer ${adminToken}`)).status
      ).toBe(409);

      // Inventory increased from 4 -> 16 and low-stock alert resolved automatically
      const inv = await Inventory.findOne({ product: saree._id, location: ahmedabad._id });
      expect(inv.quantity).toBe(16);

      const activeAlerts = await request(app).get("/api/alerts/low-stock").set("Authorization", `Bearer ${adminToken}`);
      expect(activeAlerts.status).toBe(200);
      expect(activeAlerts.body.data).toHaveLength(0);

      const closedAlert = await LowStockAlert.findOne({ product: saree._id, location: ahmedabad._id });
      expect(closedAlert.active).toBe(false);
    });

    test("admin can cancel a pending PO; other roles get 403", async () => {
      const created = await request(app)
        .post("/api/purchase-orders")
        .set("Authorization", `Bearer ${staffToken}`)
        .send({
          supplier: supplier._id,
          location: surat._id,
          items: [{ product: kurta._id, quantity: 5, unitPrice: 1200 }]
        });
      expect(created.status).toBe(201);
      const poId = created.body.data._id;

      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/cancel`).set("Authorization", `Bearer ${staffToken}`)).status
      ).toBe(403);
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/cancel`).set("Authorization", `Bearer ${managerToken}`)).status
      ).toBe(403);

      const cancelled = await request(app).patch(`/api/purchase-orders/${poId}/cancel`).set("Authorization", `Bearer ${adminToken}`);
      expect(cancelled.status).toBe(200);
      expect(cancelled.body.data.status).toBe("cancelled");

      // Cannot approve a cancelled PO
      expect(
        (await request(app).patch(`/api/purchase-orders/${poId}/approve`).set("Authorization", `Bearer ${adminToken}`)).status
      ).toBe(409);
    });

    test("checkLowStock safely skips orphaned inventory rows", async () => {
      const orphanProductId = new mongoose.Types.ObjectId();
      await Inventory.create({ product: orphanProductId, location: ahmedabad._id, quantity: 1 });
      await expect(checkLowStock()).resolves.toBeUndefined();
      await Inventory.deleteOne({ product: orphanProductId, location: ahmedabad._id });
    });
  });

  describe("Delete constraints & 404", () => {
    test("deleting non-existent PO returns 404 via getOne", async () => {
      const fakeId = new mongoose.Types.ObjectId();
      const res = await request(app).get(`/api/purchase-orders/${fakeId}`).set("Authorization", `Bearer ${adminToken}`);
      expect(res.status).toBe(404);
      expect(await PurchaseOrder.countDocuments()).toBe(2);
      expect(await Supplier.countDocuments()).toBe(1);
      expect(await Product.countDocuments()).toBe(2);
      expect(await Location.countDocuments()).toBe(2);
    });
  });
});
