const express = require("express");
const { authenticate, authorize } = require("../middleware/auth");
const auth = require("../controllers/authController");
const catalog = require("../controllers/catalogController");
const inventory = require("../controllers/inventoryController");
const po = require("../controllers/purchaseOrderController");
const alerts = require("../controllers/alertController");

const router = express.Router();

router.post("/auth/register", auth.register);
router.post("/auth/login", auth.login);
router.get("/auth/me", authenticate, auth.me);

const admin = authorize("admin");
const inventoryRoles = authorize("admin", "inventory_manager");
const purchasingRoles = authorize("admin", "purchasing_staff");

router.get("/products", authenticate, catalog.product.list);
router.post("/products", authenticate, admin, catalog.product.create);
router.put("/products/:id", authenticate, admin, catalog.product.update);
router.delete("/products/:id", authenticate, admin, catalog.product.remove);

router.get("/locations", authenticate, catalog.location.list);
router.post("/locations", authenticate, admin, catalog.location.create);
router.put("/locations/:id", authenticate, admin, catalog.location.update);
router.delete("/locations/:id", authenticate, admin, catalog.location.remove);

router.get("/suppliers", authenticate, catalog.supplier.list);
router.post("/suppliers", authenticate, purchasingRoles, catalog.supplier.create);
router.put("/suppliers/:id", authenticate, purchasingRoles, catalog.supplier.update);
router.delete("/suppliers/:id", authenticate, admin, catalog.supplier.remove);

router.get("/inventory", authenticate, inventory.list);
router.get("/inventory/summary", authenticate, inventoryRoles, inventory.summary);
router.post("/inventory", authenticate, inventoryRoles, inventory.upsert);
router.put("/inventory/:id", authenticate, inventoryRoles, inventory.update);
router.delete("/inventory/:id", authenticate, admin, inventory.remove);

router.get("/purchase-orders", authenticate, po.list);
router.get("/purchase-orders/:id", authenticate, po.getOne);
router.post("/purchase-orders", authenticate, purchasingRoles, po.create);
router.patch("/purchase-orders/:id/submit", authenticate, purchasingRoles, (req, res, next) => { req.params.action = "submit"; next(); }, po.transition);
router.patch("/purchase-orders/:id/approve", authenticate, admin, (req, res, next) => { req.params.action = "approve"; next(); }, po.transition);
router.patch("/purchase-orders/:id/order", authenticate, purchasingRoles, (req, res, next) => { req.params.action = "order"; next(); }, po.transition);
router.patch("/purchase-orders/:id/cancel", authenticate, admin, (req, res, next) => { req.params.action = "cancel"; next(); }, po.transition);
router.patch("/purchase-orders/:id/receive", authenticate, inventoryRoles, po.receive);

router.get("/alerts/low-stock", authenticate, alerts.list);

module.exports = router;
