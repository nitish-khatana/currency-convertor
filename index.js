const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = 3000;
app.use(express.json());
const DATA_DIR = path.join(__dirname, "data");
const CSV_FILE = path.join(DATA_DIR, "rates.csv");
const CDN_URL = "https://cdn.jsdelivr.net/gh/ismartcoding/currency-api@main/latest/data.json";
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Fetch rates from CDN and write them to data/rates.csv */
async function fetchAndSaveRates() {
  const res = await fetch(CDN_URL);
  if (!res.ok) throw new Error(`CDN responded with status ${res.status}`);

  const { quotes } = await res.json();

  // Ensure data directory exists
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  // Build CSV content: header + one row per currency
  const rows = ["currency,rate"];
  rows.push("USD,1"); // base currency
  for (const [currency, rate] of Object.entries(quotes)) {
    rows.push(`${currency},${rate}`);
  }

  fs.writeFileSync(CSV_FILE, rows.join("\n"), "utf-8");
  return Object.keys(quotes).length + 1; // +1 for USD
}

/** Read rates.csv and return a Map of currency -> rate */
function readRatesFromCSV() {
  if (!fs.existsSync(CSV_FILE)) {
    throw new Error("rates.csv not found. Call /api/fetch-rates first.");
  }

  const content = fs.readFileSync(CSV_FILE, "utf-8");
  const lines = content.trim().split("\n");
  const rates = new Map();

  // Skip header row
  for (let i = 1; i < lines.length; i++) {
    const [currency, rate] = lines[i].split(",");
    rates.set(currency.trim(), parseFloat(rate));
  }

  return rates;
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

/**
 * POST /api/fetch-rates
 * Fetches the latest rates from the CDN and saves to CSV.
 */
app.get("/api/fetch-rates", async (_req, res) => {
  try {
    const count = await fetchAndSaveRates();
    res.json({
      success: true,
      message: `Fetched and saved ${count} currency rates to CSV.`,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/convert
 * Query params:
 *   from   - source currency code (e.g. USD)
 *   to     - target currency code (e.g. INR)
 *   amount - optional, defaults to 1
 *
 * Returns the converted amount using rates stored in the CSV.
 */
app.post("/api/convert", (req, res) => {
  try {
    const { from, to, amount } = req.body;

    if (!from || !to) {
      return res
        .status(400)
        .json({ success: false, error: "'from' and 'to' query params are required." });
    }

    const fromCode = from.toUpperCase();
    const toCode = to.toUpperCase();
    const amt = parseFloat(amount) || 1;

    const rates = readRatesFromCSV();

    if (!rates.has(fromCode)) {
      return res
        .status(404)
        .json({ success: false, error: `Currency '${fromCode}' not found.` });
    }
    if (!rates.has(toCode)) {
      return res
        .status(404)
        .json({ success: false, error: `Currency '${toCode}' not found.` });
    }

    const fromRate = rates.get(fromCode);
    const toRate = rates.get(toCode);
    const convertedRate = toRate / fromRate;
    const result = amt * convertedRate;

    res.json({
      success: true,
      from: fromCode,
      to: toCode,
      amount: amt,
      rate: parseFloat(convertedRate.toFixed(6)),
      result: parseFloat(result.toFixed(6)),
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Start server — fetch rates on startup so the CSV is ready
// ---------------------------------------------------------------------------
app.listen(PORT, async () => {
  console.log(`🚀 Currency API running on http://localhost:${PORT}`);
  try {
    const count = await fetchAndSaveRates();
    console.log(`✅ Loaded ${count} currency rates into data/rates.csv`);
  } catch (err) {
    console.error("⚠️  Failed to fetch initial rates:", err.message);
  }
});
