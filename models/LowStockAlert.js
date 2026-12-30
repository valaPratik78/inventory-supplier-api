const mongoose = require("mongoose");

const lowStockAlertSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
  location: { type: mongoose.Schema.Types.ObjectId, ref: "Location", required: true },
  quantity: { type: Number, required: true },
  threshold: { type: Number, required: true },
  active: { type: Boolean, default: true }
}, { timestamps: true });

lowStockAlertSchema.index({ product: 1, location: 1, active: 1 });

module.exports = mongoose.model("LowStockAlert", lowStockAlertSchema);
