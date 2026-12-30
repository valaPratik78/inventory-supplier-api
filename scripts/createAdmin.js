// Usage (from the project folder):
//   node scripts/createAdmin.js admin@example.com "YourPassword123"
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const mongoose = require("mongoose");
const app = require("../app");

async function main() {
  const [email, password] = process.argv.slice(2);
  if (!email || !password) {
    throw new Error('Run: node scripts/createAdmin.js admin@example.com "YourPassword123"');
  }

  await mongoose.connect(process.env.MONGODB_URI);
  const users = mongoose.connection.collection("users");
  const filter = { email: email.trim().toLowerCase() };
  let user = await users.findOne(filter) || await users.findOne({ email });
  const existed = Boolean(user);

  // New account: use the app's own register API so the password is hashed correctly
  if (!existed) {
    const server = app.listen(0);
    try {
      const res = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Admin User", email, password })
      });
      if (!res.ok) throw new Error(`Register failed: ${await res.text()}`);
    } finally {
      server.close();
    }
    user = await users.findOne(filter) || await users.findOne({ email });
    if (!user) throw new Error("User was not saved in the 'users' collection");
  }

  await users.updateOne({ _id: user._id }, { $set: { role: "admin" } });
  console.log(`Done. ${email} is now an admin.`);
  if (existed) console.log("This account already existed, so its old password is unchanged.");
}

main()
  .catch(err => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
