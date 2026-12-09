
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const path = require("path");
const crypto = require("crypto");

const {
  initializeApp,
  getApps,
  cert
} = require("firebase-admin/app");

const {
  getFirestore,
  FieldValue
} = require("firebase-admin/firestore");

const app = express();

app.set("trust proxy", 1);

app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"]
      }
    }
  })
);

app.use(express.json({ limit: "100kb" }));

app.use(
  "/api/",
  rateLimit({
    windowMs: 60000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false
  })
);

const PORT = process.env.PORT || 3000;

const SEATS_PER_HELICOPTER = 4;
const MAX_PASSENGERS = 40;
const MAX_PAYMENT = 250000;
const RESERVATION_MINUTES = 15;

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

// FIREBASE CONNECTION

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

// APPLICATION ERROR

function appError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// CLEAN TEXT

function cleanText(value, maxLength = 200) {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim().slice(0, maxLength);
}

// NORMALIZE PHONE

function normalizePhone(value) {
  let phone = String(value || "")
    .trim()
    .replace(/[\s()-]/g, "");

  if (phone.startsWith("+")) {
    phone = phone.slice(1);
  }

  if (phone.startsWith("0")) {
    phone = "254" + phone.slice(1);
  }

  if (/^[17]\d{8}$/.test(phone)) {
    phone = "254" + phone;
  }

  return /^254[17]\d{8}$/.test(phone)
    ? phone
    : null;
}

// CALCULATE BOOKING PRICE

function calculatePrice(
  duration,
  seats,
  bookingType
) {
  duration = Number(duration);
  seats = Number(seats);

  if (
    !Object.hasOwn(PRICES, duration) ||
    !Number.isInteger(seats) ||
    seats < 1 ||
    seats > MAX_PASSENGERS ||
    !["individual", "private"].includes(
      bookingType
    )
  ) {
    throw appError(
      "Invalid flight package or passenger count."
    );
  }

  const helicopters = Math.ceil(
    seats / SEATS_PER_HELICOPTER
  );

  const amount =
    bookingType === "private"
      ? PRIVATE_PRICES[duration] * helicopters
      : PRICES[duration] * seats;

  return {
    duration,
    seats,
    bookingType,
    helicopters,
    amount,
    currency: "KES"
  };
}

// VALIDATE FLIGHT SCHEDULE

function getFlightWindow(
  flightDate,
  flightTime,
  duration
) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(flightDate) ||
    !/^\d{2}:\d{2}$/.test(flightTime)
  ) {
    throw appError(
      "Invalid flight date or time."
    );
  }

  const start = new Date(
    `${flightDate}T${flightTime}:00+03:00`
  ).getTime();

  if (
    !Number.isFinite(start) ||
    start <= Date.now()
  ) {
    throw appError(
      "Please select a future flight schedule."
    );
  }

  const localDate = new Date(
    start + 3 * 60 * 60 * 1000
  ).toISOString().slice(0, 16);

  if (
    localDate !==
    `${flightDate}T${flightTime}`
  ) {
    throw appError(
      "Invalid calendar date or time."
    );
  }

  const end =
    start + duration * 60 * 1000;

  return { start, end };
}

// CHECK APPROVED ROUTES

function routeApproved(
  aircraft,
  pickup,
  destination,
  dropoff
) {
  const routes = aircraft.approvedRoutes;

  if (!Array.isArray(routes)) {
    return false;
  }

  const normalize = (value) =>
    String(value || "").trim().toLowerCase();

  return routes.some((route) => {
    if (!route || typeof route !== "object") {
      return false;
    }

    return (
      normalize(route.pickup) ===
        normalize(pickup) &&
      normalize(route.destination) ===
        normalize(destination) &&
      normalize(route.dropoff) ===
        normalize(dropoff)
    );
  });
}

// CHECK OPERATING HOURS

function operatingWindowApproved(
  aircraft,
  start,
  end
) {
  if (
    !Array.isArray(
      aircraft.operatingWindows
    )
  ) {
    return false;
  }

  return aircraft.operatingWindows.some(
    (window) =>
      window &&
      Number.isFinite(window.start) &&
      Number.isFinite(window.end) &&
      window.start <= start &&
      window.end >= end
  );
}

// CHECK RESERVATION CONFLICT

function reservationConflict(
  reservation,
  helicopterId,
  start,
  end,
  now
) {
  if (
    reservation.helicopterId !== helicopterId
  ) {
    return false;
  }

  const overlapping =
    reservation.start < end &&
    reservation.end > start;

  if (!overlapping) {
    return false;
  }

  if (
    [
      "confirmed",
      "paid",
      "payment_processing"
    ].includes(reservation.status)
  ) {
    return true;
  }

  return (
    reservation.status === "reserved" &&
    reservation.expiresAt > now
  );
}

// HEALTH CHECK

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    service: "Aviation Nation Kenya",
    server: "Express",
    status: "running"
  });
});

// FIREBASE CONNECTION TEST

app.get("/api/firebase/test", async (req, res) => {
  try {
    await getDb()
      .collection("_system")
      .doc("connection_test")
      .get();

    res.json({
      success: true,
      firebase: "connected"
    });

  } catch (error) {
    console.error(
      "Firebase connection failed"
    );

    res.status(500).json({
      success: false,
      firebase: "connection_failed"
    });
  }
});

// FLIGHT PACKAGES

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

// PRICE QUOTE

app.post("/api/quote", (req, res) => {
  try {
    const quote = calculatePrice(
      req.body.duration,
      req.body.seats,
      req.body.bookingType
    );

    res.json({
      success: true,
      ...quote,
      onlinePaymentEligible:
        quote.amount <= MAX_PAYMENT
    });

  } catch (error) {
    res.status(error.status || 400).json({
      success: false,
      message: error.message
    });
  }
});

// CREATE BOOKING

app.post(
  "/api/booking/create",
  async (req, res) => {
    try {
      if (
        process.env.BOOKINGS_ENABLED !== "true"
      ) {
        return res.status(503).json({
          success: false,
          message:
            "Online bookings are not yet open."
        });
      }

      const body = req.body || {};

      const quote = calculatePrice(
        body.duration,
        body.seats,
        body.bookingType
      );

      if (quote.amount > MAX_PAYMENT) {
        throw appError(
          "This booking exceeds the online " +
          "payment limit. Please contact support."
        );
      }

      const fullName = cleanText(
        body.fullName,
        120
      );

      const email = cleanText(
        body.email,
        254
      ).toLowerCase();

      const phone = normalizePhone(
        body.phone
      );

      const mpesaPhone = normalizePhone(
        body.mpesaPhone
      );

      const pickup = cleanText(body.pickup);

      const destination = cleanText(
        body.destination
      );

      const dropoff = cleanText(
        body.dropoff
      );

      const flightDate = cleanText(
        body.flightDate,
        10
      );

      const flightTime = cleanText(
        body.flightTime,
        5
      );

      const instructions = cleanText(
        body.instructions,
        1000
      );

      if (
        !fullName ||
        !phone ||
        !mpesaPhone ||
        !pickup ||
        !destination ||
        !dropoff ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        throw appError(
          "Please provide valid customer " +
          "and flight details."
        );
      }

      if (
        !Array.isArray(body.passengers) ||
        body.passengers.length !== quote.seats
      ) {
        throw appError(
          "Passenger details are incomplete."
        );
      }

      const passengers = body.passengers.map(
        (passenger) => ({
          name: cleanText(
            passenger && passenger.name,
            120
          )
        })
      );

      if (
        passengers.some(
          (passenger) => !passenger.name
        )
      ) {
        throw appError(
          "Every passenger must have a name."
        );
      }

      const { start, end } = getFlightWindow(
        flightDate,
        flightTime,
        quote.duration
      );

      const db = getDb();

      const reference =
        "ANK-" + crypto.randomUUID();

      const bookingRef = db
        .collection("bookings")
        .doc(reference);

      const lockRef = db
        .collection("_system")
        .doc("availability_lock");

      const result = await db.runTransaction(
        async (transaction) => {
          const now = Date.now();

          if (start <= now) {
            throw appError(
              "The selected flight time has passed."
            );
          }

          const expiresAt =
            now + RESERVATION_MINUTES * 60000;

          // Read shared availability lock.

          await transaction.get(lockRef);

          // Find active aircraft.

          const aircraftSnapshot =
            await transaction.get(
              db.collection("helicopters")
                .where("active", "==", true)
            );

          // Find potentially overlapping bookings.

          const reservationsSnapshot =
            await transaction.get(
              db.collection("reservations")
                .where("end", ">", start)
            );

          const reservations =
            reservationsSnapshot.docs.map(
              (doc) => doc.data()
            );

          const availableAircraft =
            aircraftSnapshot.docs
              .map((doc) => ({
                ...doc.data(),
                id: doc.id
              }))
              .filter((aircraft) => {
                if (
                  aircraft.operatorApproved !== true ||
                  aircraft.capacity !==
                    SEATS_PER_HELICOPTER
                ) {
                  return false;
                }

                if (
                  !routeApproved(
                    aircraft,
                    pickup,
                    destination,
                    dropoff
                  )
                ) {
                  return false;
                }

                if (
                  !operatingWindowApproved(
                    aircraft,
                    start,
                    end
                  )
                ) {
                  return false;
                }

                return !reservations.some(
                  (reservation) =>
                    reservationConflict(
                      reservation,
                      aircraft.id,
                      start,
                      end,
                      now
                    )
                );
              });

          if (
            availableAircraft.length <
            quote.helicopters
          ) {
            throw appError(
              "No sufficient approved aircraft " +
              "are available for your selected " +
              "route and schedule.",
              409
            );
          }

          const helicopterIds =
            availableAircraft
              .slice(0, quote.helicopters)
              .map((aircraft) => aircraft.id);

          // Save booking.

          transaction.create(bookingRef, {
            reference,
            fullName,
            email,
            phone,
            mpesaPhone,
            passengers,
            pickup,
            destination,
            dropoff,
            flightDate,
            flightTime,
            instructions,

            duration: quote.duration,
            seats: quote.seats,
            bookingType: quote.bookingType,
            helicopters: quote.helicopters,
            helicopterIds,

            amount: quote.amount,
            currency: "KES",

            start,
            end,
            expiresAt,

            bookingStatus:
              "availability_approved",

            paymentStatus: "unpaid",

            createdAt:
              FieldValue.serverTimestamp(),

            updatedAt:
              FieldValue.serverTimestamp()
          });

          // Reserve assigned helicopters.

          for (
            const helicopterId of helicopterIds
          ) {
            const reservationRef = db
              .collection("reservations")
              .doc(
                reference + "_" + helicopterId
              );

            transaction.create(
              reservationRef,
              {
                reference,
                helicopterId,
                start,
                end,
                expiresAt,
                status: "reserved",
                createdAt:
                  FieldValue.serverTimestamp()
              }
            );
          }

          // Update lock to prevent simultaneous
          // bookings from allocating the same aircraft.

          transaction.set(
            lockRef,
            {
              updatedAt:
                FieldValue.serverTimestamp()
            },
            { merge: true }
          );

          return {
            reference,
            amount: quote.amount,
            currency: "KES",
            expiresAt,
            bookingStatus:
              "availability_approved",
            paymentStatus: "unpaid"
          };
        }
      );

      return res.status(201).json({
        success: true,
        ...result
      });

    } catch (error) {
      console.error(
        "Booking creation failed:",
        error.code || error.status || "internal"
      );

      return res.status(
        error.status || 500
      ).json({
        success: false,
        message: error.status
          ? error.message
          : "Unable to process your booking. " +
            "Please contact support."
      });
    }
  }
);

// MPESA PAYMENT ENDPOINT
// Disabled until payment verification is integrated.

app.post(
  "/api/payment/initiate",
  (req, res) => {
    res.status(503).json({
      success: false,
      message:
        "Online payments are not yet open."
    });
  }
);

// PAYMENT WEBHOOK
// Disabled until provider verification is configured.

app.post(
  "/api/payment/webhook",
  (req, res) => {
    res.status(503).json({
      success: false
    });
  }
);

// SERVE WEBSITE

app.use(
  express.static(
    path.join(__dirname, "public")
  )
);

// UNKNOWN API ENDPOINT

app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    message: "Endpoint not found."
  });
});

// GLOBAL ERROR HANDLER

app.use((error, req, res, next) => {
  console.error(
    "Server request failed"
  );

  res.status(500).json({
    success: false,
    message: "Internal server error."
  });
});

// START SERVER

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(
      `Aviation Nation Kenya running on port ${PORT}`
    );
  });
}

// EXPORT FOR VERCEL

module.exports = app;
