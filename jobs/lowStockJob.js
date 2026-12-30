const cron = require("node-cron");
const Inventory = require("../models/Inventory");
const LowStockAlert = require("../models/LowStockAlert");

async function checkLowStock() {
  const rows = await Inventory.find().populate("product", "name lowStockThreshold");
  for (const row of rows) {
    if (!row.product) continue;
    const threshold = row.product.lowStockThreshold ?? 10;
    if (row.quantity < threshold) {
      await LowStockAlert.updateOne(
        { product: row.product._id, location: row.location, active: true },
        { $setOnInsert: { quantity: row.quantity, threshold, active: true } },
        { upsert: true }
      );
      // Keep the alert's quantity current while it remains active.
      await LowStockAlert.updateOne(
        { product: row.product._id, location: row.location, active: true },
        { $set: { quantity: row.quantity, threshold } }
      );
    } else {
      await LowStockAlert.updateMany(
        { product: row.product._id, location: row.location, active: true },
        { $set: { active: false } }
      );
    }
  }
}

function startLowStockJob() {
  const schedule = process.env.LOW_STOCK_CRON || "0 * * * *";
  cron.schedule(schedule, () => checkLowStock().catch(err => console.error("Low-stock job failed:", err)));
}

module.exports = { checkLowStock, startLowStockJob };
