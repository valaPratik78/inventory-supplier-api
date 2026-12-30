const Product = require("../models/Product");
const Location = require("../models/Location");
const Supplier = require("../models/Supplier");

const list = Model => async (req, res, next) => {
  try { res.json({ success: true, data: await Model.find().sort({ createdAt: -1 }) }); }
  catch (e) { next(e); }
};
const create = Model => async (req, res, next) => {
  try { res.status(201).json({ success: true, data: await Model.create(req.body) }); }
  catch (e) { next(e); }
};
const update = Model => async (req, res, next) => {
  try {
    const item = await Model.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!item) return res.status(404).json({ success: false, message: "Record not found" });
    res.json({ success: true, data: item });
  } catch (e) { next(e); }
};
const remove = Model => async (req, res, next) => {
  try {
    const item = await Model.findByIdAndDelete(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: "Record not found" });
    res.json({ success: true, message: "Deleted" });
  } catch (e) { next(e); }
};

module.exports = {
  product: { list: list(Product), create: create(Product), update: update(Product), remove: remove(Product) },
  location: { list: list(Location), create: create(Location), update: update(Location), remove: remove(Location) },
  supplier: { list: list(Supplier), create: create(Supplier), update: update(Supplier), remove: remove(Supplier) }
};
