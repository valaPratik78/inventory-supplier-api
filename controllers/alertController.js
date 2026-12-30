const LowStockAlert = require("../models/LowStockAlert");

async function list(req, res, next) {
  try {
    const data = await LowStockAlert.find({ active: true })
      .populate("product", "name sku lowStockThreshold")
      .populate("location", "name city")
      .sort({ createdAt: -1 });
    res.json({ success: true, data });
  } catch (e) { next(e); }
}

module.exports = { list };
