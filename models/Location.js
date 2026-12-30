const mongoose = require("mongoose");

const locationSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  city: { type: String, required: true, trim: true },
  address: { type: String, default: "" }
}, { timestamps: true });

module.exports = mongoose.model("Location", locationSchema);
