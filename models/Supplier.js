const mongoose = require("mongoose");

const supplierSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, lowercase: true, trim: true },
  phone: { type: String, trim: true },
  address: { type: String, default: "" }
}, { timestamps: true });

module.exports = mongoose.model("Supplier", supplierSchema);
