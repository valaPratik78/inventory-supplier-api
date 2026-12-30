const mongoose = require("mongoose");
const PurchaseOrder = require("../models/PurchaseOrder");
const Inventory = require("../models/Inventory");
const Supplier = require("../models/Supplier");
const Location = require("../models/Location");
const Product = require("../models/Product");
const { checkLowStock } = require("../jobs/lowStockJob");

function isTransactionUnsupported(error) {
  return (
    error?.code === 20 ||
    error?.codeName === "IllegalOperation" ||
    /transaction numbers are only allowed on a replica set|transactions are not supported/i.test(error?.message || "")
  );
}

async function create(req, res, next) {
  try {
    const { supplier, location, items, status } = req.body;
    if (!supplier || !location || !Array.isArray(items) || !items.length) {
      return res.status(400).json({ success: false, message: "supplier, location and at least one item are required" });
    }
    if (!mongoose.isValidObjectId(supplier) || !mongoose.isValidObjectId(location)) {
      return res.status(400).json({ success: false, message: "Invalid supplier or location ID" });
    }
    const initialStatus = status === "draft" ? "draft" : "pending";
    if (status !== undefined && status !== "draft" && status !== "pending") {
      return res.status(400).json({ success: false, message: "Initial status must be draft or pending" });
    }

    const [s, l] = await Promise.all([Supplier.findById(supplier), Location.findById(location)]);
    if (!s || !l) return res.status(404).json({ success: false, message: "Supplier or location not found" });

    const normalizedItems = [];
    for (const item of items) {
      const qty = Number(item.quantity);
      const price = Number(item.unitPrice);
      if (!item.product || !mongoose.isValidObjectId(item.product) || !Number.isFinite(qty) || qty < 1 || !Number.isFinite(price) || price < 0) {
        return res.status(400).json({ success: false, message: "Each item needs a valid product, quantity >= 1 and unitPrice >= 0" });
      }
      if (!(await Product.exists({ _id: item.product }))) return res.status(404).json({ success: false, message: "A product was not found" });
      normalizedItems.push({ product: item.product, quantity: qty, unitPrice: price });
    }
    const po = await PurchaseOrder.create({ supplier, location, items: normalizedItems, createdBy: req.user._id, status: initialStatus });
    res.status(201).json({ success: true, data: po });
  } catch (e) { next(e); }
}

async function list(req, res, next) {
  try {
    const data = await PurchaseOrder.find().populate("supplier", "name email").populate("location", "name city")
      .populate("items.product", "name sku").populate("createdBy", "name email role").sort({ createdAt: -1 });
    res.json({ success: true, data });
  } catch (e) { next(e); }
}

async function getOne(req, res, next) {
  try {
    const data = await PurchaseOrder.findById(req.params.id).populate("supplier").populate("location")
      .populate("items.product", "name sku").populate("createdBy", "name email role");
    if (!data) return res.status(404).json({ success: false, message: "Purchase order not found" });
    res.json({ success: true, data });
  } catch (e) { next(e); }
}

async function transition(req, res, next) {
  try {
    const po = await PurchaseOrder.findById(req.params.id);
    if (!po) return res.status(404).json({ success: false, message: "Purchase order not found" });
    const action = req.params.action;
    const transitions = {
      submit: { allowedFrom: ["draft"], nextStatus: "pending" },
      approve: { allowedFrom: ["pending"], nextStatus: "approved" },
      order: { allowedFrom: ["approved"], nextStatus: "ordered" },
      cancel: { allowedFrom: ["draft", "pending", "approved", "ordered"], nextStatus: "cancelled" }
    };
    const rule = transitions[action];
    if (!rule || !rule.allowedFrom.includes(po.status)) {
      return res.status(409).json({ success: false, message: `Cannot ${action} a purchase order with status ${po.status}` });
    }
    po.status = rule.nextStatus;
    await po.save();
    res.json({ success: true, data: po });
  } catch (e) { next(e); }
}

async function receiveWithoutTransaction(poId) {
  const existing = await PurchaseOrder.findById(poId);
  if (!existing) {
    const e = new Error("Purchase order not found");
    e.statusCode = 404;
    throw e;
  }
  if (existing.status !== "ordered") {
    const e = new Error("Only ordered purchase orders can be received");
    e.statusCode = 409;
    throw e;
  }

  const receivedAt = new Date();
  const claimed = await PurchaseOrder.findOneAndUpdate(
    { _id: poId, status: "ordered" },
    { $set: { status: "received", receivedAt } },
    { new: true }
  );
  if (!claimed) {
    const e = new Error("Only ordered purchase orders can be received");
    e.statusCode = 409;
    throw e;
  }

  try {
    for (const item of claimed.items) {
      await Inventory.findOneAndUpdate(
        { product: item.product, location: claimed.location },
        { $inc: { quantity: item.quantity } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    }
  } catch (err) {
    await PurchaseOrder.updateOne({ _id: poId }, { $set: { status: "ordered" }, $unset: { receivedAt: 1 } });
    throw err;
  }

  return claimed;
}

async function receive(req, res, next) {
  let result;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const po = await PurchaseOrder.findById(req.params.id).session(session);
      if (!po) { const e = new Error("Purchase order not found"); e.statusCode = 404; throw e; }
      if (po.status !== "ordered") { const e = new Error("Only ordered purchase orders can be received"); e.statusCode = 409; throw e; }

      for (const item of po.items) {
        await Inventory.findOneAndUpdate(
          { product: item.product, location: po.location },
          { $inc: { quantity: item.quantity } },
          { upsert: true, new: true, session, setDefaultsOnInsert: true }
        );
      }
      po.status = "received";
      po.receivedAt = new Date();
      await po.save({ session });
      result = po;
    });
  } catch (e) {
    if (!isTransactionUnsupported(e)) {
      return next(e);
    }
    try {
      result = await receiveWithoutTransaction(req.params.id);
    } catch (fallbackErr) {
      return next(fallbackErr);
    }
  } finally {
    await session.endSession();
  }

  await checkLowStock().catch(() => {});
  res.json({ success: true, data: result });
}

module.exports = { create, list, getOne, transition, receive };
