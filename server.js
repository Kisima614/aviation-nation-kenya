
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");

const {
  initializeApp,
  getApps,
  cert
} = require("firebase-admin/app");

const {
  getFirestore
} = require("firebase-admin/firestore");

const app = express();

app.set("trust proxy", 1);

app.use(helmet());

app.use(express.json({
  limit: "100kb"
}));

app.use("/api/", rateLimit({
  windowMs: 60000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false
}));

const PORT = process.env.PORT || 3000;

const PRICES = {
  45: 10500,
  60: 15000,
  120: 25000
};

const PRIVATE_PRICES = {
  45: 23100,
  60: 33000,
  120: 55000
};

function getDb() {
  if (!getApps().length) {
    const credentials =
      process.env.FIREBASE_SERVICE_ACCOUNT;

    if (!credentials) {
      throw new Error(
        "Firebase credentials missing"
      );
    }

    initializeApp({
      credential: cert(
        JSON.parse(credentials)
      )
    });
  }

  return getFirestore();
}

// Server health check

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    service: "Aviation Nation Kenya",
    server: "Express",
    status: "running"
  });
});

// Firebase connection test

app.get("/api/firebase/test", async (req, res) => {
  try {
    const db = getDb();

    await db
      .collection("_system")
      .doc("connection_test")
      .get();

    res.json({
      success: true,
      firebase: "connected"
    });

  } catch (error) {
    console.error("Firebase connection failed");

    res.status(500).json({
      success: false,
      firebase: "connection_failed"
    });
  }
});

// Flight packages

app.get("/api/packages", (req, res) => {
  res.json({
    success: true,
    currency: "KES",
    packages: [
      {
        duration: 45,
        individual: 10500,
        private: 23100
      },
      {
        duration: 60,
        individual: 15000,
        private: 33000
      },
      {
        duration: 120,
        individual: 25000,
        private: 55000
      }
    ]
  });
});

// Automatic price calculation

app.post("/api/quote", (req, res) => {
  const duration = Number(req.body.duration);
  const seats = Number(req.body.seats);
  const bookingType = req.body.bookingType;

  if (
    !Object.hasOwn(PRICES, duration) ||
    !Number.isInteger(seats) ||
    seats < 1 ||
    seats > 40 ||
    !["individual", "private"].includes(
      bookingType
    )
  ) {
    return res.status(400).json({
      success: false,
      message: "Invalid booking details."
    });
  }

  const helicopters = Math.ceil(seats / 4);

  const amount =
    bookingType === "private"
      ? PRIVATE_PRICES[duration] * helicopters
      : PRICES[duration] * seats;

  res.json({
    success: true,
    duration,
    seats,
    bookingType,
    helicopters,
    amount,
    currency: "KES"
  });
});

// Booking endpoint

app.post("/api/booking/create", (req, res) => {
  res.status(503).json({
    success: false,
    message: "Online bookings are not yet open."
  });
});

// M-Pesa payment endpoint

app.post("/api/payment/initiate", (req, res) => {
  res.status(503).json({
    success: false,
    message: "Online payments are not yet open."
  });
});

// Static website files

app.use(express.static(
  path.join(__dirname, "public")
));

// Unknown API routes

app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    message: "Endpoint not found."
  });
});

// Error handler

app.use((error, req, res, next) => {
  console.error("Server request failed");

  res.status(500).json({
    success: false,
    message: "Internal server error."
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(
      `Aviation Nation Kenya running on port ${PORT}`
    );
  });
}

module.exports = app;
