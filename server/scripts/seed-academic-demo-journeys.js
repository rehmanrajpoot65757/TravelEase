const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const mongoose = require("mongoose");
const Journey = require("../models/Journey");

const CONFIRMATION = "SEED_ACADEMIC_DEMO_JOURNEYS";
const DATABASE_NAME = "TravelEase";
const sampleDepartures = [
  { hour: 8, ticketPrice: 1800 },
  { hour: 10, ticketPrice: 2000 },
  { hour: 12, ticketPrice: 2200 },
  { hour: 14, ticketPrice: 2400 },
  { hour: 16, ticketPrice: 2600 }
];

function getPakistanDate(daysAhead) {
  const target = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(target).map(({ type, value }) => [type, value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

function atPakistanTime(date, hour) {
  return new Date(Date.UTC(date.year, date.month - 1, date.day, hour - 5));
}

function validateProductionTarget(uri) {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error("MONGO_URI must be a valid MongoDB URI");
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, "").split("/")[0] || "");
  if (parsed.protocol !== "mongodb+srv:" || !parsed.hostname.toLowerCase().endsWith(".mongodb.net") || database !== DATABASE_NAME) {
    throw new Error("Refusing to seed: target must be the configured MongoDB Atlas TravelEase database");
  }
}

async function seedAcademicDemoJourneys() {
  if (process.env.NODE_ENV !== "production" || process.env.TRAVELEASE_DEMO_SEED_CONFIRM !== CONFIRMATION) {
    throw new Error("Refusing to seed without NODE_ENV=production and explicit demo-seed confirmation");
  }
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required");
  validateProductionTarget(process.env.MONGO_URI);

  await mongoose.connect(process.env.MONGO_URI);
  const date = getPakistanDate(60);
  let created = 0;
  let skipped = 0;

  for (const { hour, ticketPrice } of sampleDepartures) {
    const departureDateTime = atPakistanTime(date, hour);
    const demoKey = ["academic-lahore-islamabad-bus", String(hour).padStart(2, "0"), "v1"].join("-");
    const alreadySeeded = await Journey.exists({ demoKey });
    if (alreadySeeded) {
      skipped += 1;
      continue;
    }

    const identity = {
      company: /^Faisal Movers \(DEMO\)$/i,
      transportType: "Bus",
      origin: /^Lahore$/i,
      destination: /^Islamabad$/i,
      departureDateTime
    };
    const existingJourney = await Journey.exists(identity);
    if (existingJourney) {
      skipped += 1;
      continue;
    }

    const journey = new Journey({
      company: "Faisal Movers (DEMO)",
      transportType: "Bus",
      origin: "Lahore",
      destination: "Islamabad",
      departureDateTime,
      arrivalDateTime: new Date(departureDateTime.getTime() + 4 * 60 * 60 * 1000),
      ticketPrice,
      totalSeats: 40,
      availableSeats: 40,
      status: "scheduled",
      isDemo: true,
      demoKey
    });
    try {
      await journey.save();
      created += 1;
    } catch (error) {
      if (error.code !== 11000) throw error;
      skipped += 1;
    }
  }

  console.log("Academic demo journey seed finished: " + created + " inserted, " + skipped + " skipped. Existing records were not updated or deleted.");
}

seedAcademicDemoJourneys()
  .catch((error) => {
    const name = typeof error?.name === "string" && /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(error.name)
      ? error.name
      : "Error";
    const code = typeof error?.code === "string" || typeof error?.code === "number"
      ? String(error.code).replace(/[^A-Za-z0-9_.-]/g, "").slice(0, 80)
      : undefined;
    console.error("Academic demo journey seed failed:", { name, ...(code ? { code } : {}) });
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
