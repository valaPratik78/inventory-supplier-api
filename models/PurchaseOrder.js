const mongoose = require("mongoose");

const purchaseOrderSchema = new mongoose.Schema({
  supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true },
  location: { type: mongoose.Schema.Types.ObjectId, ref: "Location", required: true },
  items: [{
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 }
  }],
  status: {
    type: String,
    enum: ["draft", "pending", "approved", "ordered", "received", "cancelled"],
    default: "pending"
  },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  receivedAt: Date
}, { timestamps: true });

module.exports = mongoose.model("PurchaseOrder", purchaseOrderSchema);
