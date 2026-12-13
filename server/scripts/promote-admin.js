const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const mongoose = require("mongoose");
const User = require("../models/User");

async function promoteAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required");
  if (!email) throw new Error("Set ADMIN_EMAIL to the registered account to promote");

  await mongoose.connect(process.env.MONGO_URI);
  const result = await User.updateOne({ email }, { $set: { role: "admin" } });
  if (!result.matchedCount) throw new Error("No registered user matched ADMIN_EMAIL");
  console.log("Registered account was granted the admin role.");
}

promoteAdmin()
  .catch((error) => {
    const name = typeof error?.name === "string" && /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(error.name)
      ? error.name
      : "Error";
    const code = typeof error?.code === "string" || typeof error?.code === "number"
      ? String(error.code).replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 80)
      : undefined;
    console.error("Admin promotion failed:", { name, ...(code ? { code } : {}) });
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
