require("dotenv").config();
const app = require("./app");
const connectDB = require("./config/db");
const { startLowStockJob } = require("./jobs/lowStockJob");

const PORT = process.env.PORT || 5000;

connectDB()
  .then(() => {
    app.listen(PORT, () => console.log(`API running on port ${PORT}`));
    startLowStockJob();
  })
  .catch(err => {
    console.error("Unable to start server:", err.message);
    process.exit(1);
  });
