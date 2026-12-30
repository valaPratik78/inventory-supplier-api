const Inventory = require("../models/Inventory");
const Product = require("../models/Product");
const Location = require("../models/Location");
const { checkLowStock } = require("../jobs/lowStockJob");

async function list(req, res, next) {
  try {
    const filter = {};
    if (req.query.product) filter.product = req.query.product;
    if (req.query.location) filter.location = req.query.location;
    const rows = await Inventory.find(filter).populate("product", "name sku lowStockThreshold").populate("location", "name city");
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
}

async function upsert(req, res, next) {
  try {
    const { product, location, quantity } = req.body;
    if (!product || !location || !Number.isFinite(Number(quantity)) || Number(quantity) < 0) {
      return res.status(400).json({ success: false, message: "product, location and non-negative quantity are required" });
    }
    const [p, l] = await Promise.all([Product.findById(product), Location.findById(location)]);
    if (!p || !l) return res.status(404).json({ success: false, message: "Product or location not found" });
    const row = await Inventory.findOneAndUpdate(
      { product, location }, { $set: { quantity: Number(quantity) } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    await checkLowStock().catch(() => {});
    res.status(201).json({ success: true, data: row });
  } catch (e) { next(e); }
}

async function update(req, res, next) {
  try {
    const quantity = Number(req.body.quantity);
    if (!Number.isFinite(quantity) || quantity < 0) return res.status(400).json({ success: false, message: "quantity must be zero or greater" });
    const row = await Inventory.findByIdAndUpdate(req.params.id, { quantity }, { new: true, runValidators: true });
    if (!row) return res.status(404).json({ success: false, message: "Inventory record not found" });
    await checkLowStock().catch(() => {});
    res.json({ success: true, data: row });
  } catch (e) { next(e); }
}

async function remove(req, res, next) {
  try {
    const row = await Inventory.findByIdAndDelete(req.params.id);
    if (!row) return res.status(404).json({ success: false, message: "Inventory record not found" });
    res.json({ success: true, message: "Deleted" });
  } catch (e) { next(e); }
}

async function summary(req, res, next) {
  try {
    const result = await Inventory.aggregate([
      { $group: { _id: "$location", totalUnits: { $sum: "$quantity" }, productCount: { $sum: 1 } } },
      { $lookup: { from: "locations", localField: "_id", foreignField: "_id", as: "location" } },
      { $unwind: "$location" },
      { $project: { _id: 0, locationId: "$location._id", locationName: "$location.name", city: "$location.city", totalUnits: 1, productCount: 1 } },
      { $sort: { locationName: 1 } }
    ]);
    res.json({ success: true, data: result });
  } catch (e) { next(e); }
}

module.exports = { list, upsert, update, remove, summary };
