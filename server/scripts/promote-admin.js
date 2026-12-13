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
    console.error("Admin promotion failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
