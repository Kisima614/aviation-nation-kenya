
"use strict";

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

const {
  initiateSTKPush,
  verifyPayment
} = require("./lib/zetupay");

const {
  parseWebhook,
  getWebhookId
} = require("./lib/webhook");

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");

// ========================================
// SECURITY
// ========================================

app.use(helmet({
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
}));

app.use(express.json({
  limit: "100kb",

  verify: (req, res, buffer) => {
    if (req.path === "/api/payment/webhook") {
      req.rawBody = Buffer.from(buffer);
    }
  }
}));

app.use("/api/", rateLimit({
  windowMs: 60000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,

  skip: req =>
    req.originalUrl.split("?")[0] ===
    "/api/payment/webhook"
}));

const paymentLimiter = rateLimit({
  windowMs: 60000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false
});

const bookingLimiter = rateLimit({
  windowMs: 60000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false
});

const PORT = process.env.PORT || 3000;

const MAX_PASSENGERS = 40;
const MAX_PAYMENT = 250000;
const SEATS_PER_HELICOPTER = 4;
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

// ========================================
// FIREBASE CONNECTION
// ========================================

function getDb() {
  if (!getApps().length) {
    const credentials =
      process.env.FIREBASE_SERVICE_ACCOUNT;

    if (!credentials) {
      throw new Error(
        "Firebase credentials missing."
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

// ========================================
// ERROR HANDLING
// ========================================

function appError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendError(res, error) {
  const status =
    Number.isInteger(error.status) &&
    error.status >= 400 &&
    error.status <= 599
      ? error.status
      : 500;

  console.error(
    "Request failed:",
    error.code || status
  );

  return res.status(status).json({
    success: false,

    message: status >= 500
      ? "Service temporarily unavailable. Please contact support."
      : error.message
  });
}

// ========================================
// HELPER FUNCTIONS
// ========================================

function cleanText(value, maxLength = 200) {
  return typeof value === "string"
    ? value.trim().slice(0, maxLength)
    : "";
}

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

function validateReference(reference) {
  if (
    typeof reference !== "string" ||
    !/^ANK-[a-f0-9-]{36}$/i.test(reference)
  ) {
    throw appError(
      "Invalid booking reference."
    );
  }

  return reference;
}

function tokenHash(token) {
  return crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");
}

function authorizeBooking(booking, token) {
  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token) ||
    typeof booking.accessTokenHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(
      booking.accessTokenHash
    )
  ) {
    throw appError("Access denied.", 403);
  }

  const expected = Buffer.from(
    booking.accessTokenHash,
    "hex"
  );

  const supplied = Buffer.from(
    tokenHash(token),
    "hex"
  );

  if (!crypto.timingSafeEqual(
    expected,
    supplied
  )) {
    throw appError("Access denied.", 403);
  }
}

// ========================================
// AUTOMATIC FLIGHT PRICING
// ========================================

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

// ========================================
// FLIGHT DATE AND TIME
// ========================================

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
    start + 10800000
  ).toISOString().slice(0, 16);

  if (
    localDate !==
    `${flightDate}T${flightTime}`
  ) {
    throw appError(
      "Invalid calendar date or time."
    );
  }

  return {
    start,
    end: start + duration * 60000
  };
}

// ========================================
// AUTOMATIC AIRCRAFT AVAILABILITY
// ========================================

function normalizeLocation(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function aircraftAvailable(aircraft, booking) {
  if (
    aircraft.active !== true ||
    aircraft.operatorApproved !== true ||
    aircraft.capacity !== SEATS_PER_HELICOPTER ||
    !Array.isArray(aircraft.operatingWindows)
  ) {
    return false;
  }

  // Aircraft must be available for the entire
  // requested flight.

  const scheduleAvailable =
    aircraft.operatingWindows.some(window =>
      window &&
      Number.isFinite(window.start) &&
      Number.isFinite(window.end) &&
      window.start <= booking.start &&
      window.end >= booking.end
    );

  if (!scheduleAvailable) {
    return false;
  }

  // Supports flexible routes within an
  // operator-maintained permitted location list.
  // No individual route combinations required.

  if (
    !Array.isArray(aircraft.permittedLocations)
  ) {
    return false;
  }

  const permitted = new Set(
    aircraft.permittedLocations.map(
      normalizeLocation
    )
  );

  return [
    booking.pickup,
    booking.destination,
    booking.dropoff
  ].every(location =>
    permitted.has(
      normalizeLocation(location)
    )
  );
}

function reservationConflict(
  reservation,
  helicopterId,
  start,
  end,
  now
) {
  if (
    reservation.helicopterId !== helicopterId ||
    reservation.start >= end ||
    reservation.end <= start
  ) {
    return false;
  }

  if (
    [
      "confirmed",
      "paid",
      "payment_processing",
      "requires_review"
    ].includes(reservation.status)
  ) {
    return true;
  }

  return (
    reservation.status === "reserved" &&
    reservation.expiresAt > now
  );
}

function validAircraftIds(booking) {
  return (
    Array.isArray(booking.helicopterIds) &&
    booking.helicopterIds.length > 0 &&
    booking.helicopterIds.length ===
      Math.ceil(
        booking.seats / SEATS_PER_HELICOPTER
      ) &&
    new Set(booking.helicopterIds).size ===
      booking.helicopterIds.length
  );
}

function reservationMatches(
  reservation,
  booking,
  helicopterId,
  status
) {
  return (
    reservation.reference === booking.reference &&
    reservation.helicopterId === helicopterId &&
    reservation.start === booking.start &&
    reservation.end === booking.end &&
    reservation.status === status
  );
}

// ========================================
// HEALTH CHECK
// ========================================

app.get("/api/health", (req, res) => {
  res.set("Cache-Control", "no-store");

  res.json({
    success: true,
    service: "Aviation Nation Kenya",
    server: "Express",
    status: "running",

    bookingMode: "instant_booking",

    manualApproval: false,

    bookingsEnabled:
      process.env.BOOKINGS_ENABLED === "true",

    paymentsEnabled:
      process.env.PAYMENTS_ENABLED === "true"
  });
});

// ========================================
// FIREBASE TEST
// ========================================

app.get(
  "/api/firebase/test",
  async (req, res) => {
    try {
      await getDb()
        .collection("_system")
        .doc("connection_test")
        .get();

      res.json({
        success: true,
        firebase: "connected"
      });

    } catch {
      res.status(500).json({
        success: false,
        firebase: "connection_failed"
      });
    }
  }
);

// ========================================
// FLIGHT PACKAGES
// ========================================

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

// ========================================
// AUTOMATIC PRICE QUOTE
// ========================================

app.post("/api/quote", (req, res) => {
  try {
    const body = req.body || {};

    const quote = calculatePrice(
      body.duration,
      body.seats,
      body.bookingType
    );

    res.json({
      success: true,
      ...quote,

      onlinePaymentEligible:
        quote.amount <= MAX_PAYMENT,

      requiresOperatorApproval: false
    });

  } catch (error) {
    return sendError(res, error);
  }
});

// ========================================
// CREATE INSTANT BOOKING
// ========================================

app.post(
  "/api/booking/create",
  bookingLimiter,
  async (req, res) => {
    try {
      if (
        process.env.BOOKINGS_ENABLED !== "true"
      ) {
        throw appError(
          "Online bookings are temporarily unavailable.",
          503
        );
      }

      const body = req.body || {};

      const quote = calculatePrice(
        body.duration,
        body.seats,
        body.bookingType
      );

      if (quote.amount > MAX_PAYMENT) {
        throw appError(
          "Booking exceeds the online payment limit. Please contact us."
        );
      }

      const fullName = cleanText(
        body.fullName, 120
      );

      const email = cleanText(
        body.email, 254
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

      const dropoff = cleanText(body.dropoff);

      const flightDate = cleanText(
        body.flightDate, 10
      );

      const flightTime = cleanText(
        body.flightTime, 5
      );

      const instructions = cleanText(
        body.instructions, 1000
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
          "Please provide valid customer and flight details."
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
        passenger => ({
          name: cleanText(
            passenger && passenger.name,
            120
          )
        })
      );

      if (
        passengers.some(
          passenger => !passenger.name
        )
      ) {
        throw appError(
          "Enter all passenger names."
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

      const accessToken = crypto
        .randomBytes(32)
        .toString("hex");

      const bookingRef = db
        .collection("bookings")
        .doc(reference);

      const lockRef = db
        .collection("_system")
        .doc("availability_lock");

      const result = await db.runTransaction(
        async transaction => {
          const now = Date.now();

          if (start <= now) {
            throw appError(
              "The selected flight time has passed."
            );
          }

          const expiresAt = Math.min(
            now + RESERVATION_MINUTES * 60000,
            start
          );

          await transaction.get(lockRef);

          const aircraftSnapshot =
            await transaction.get(
              db.collection("helicopters")
                .where("active", "==", true)
            );

          const reservationSnapshot =
            await transaction.get(
              db.collection("reservations")
                .where("end", ">", start)
            );

          const reservations =
            reservationSnapshot.docs.map(
              doc => doc.data()
            );

          const flight = {
            pickup,
            destination,
            dropoff,
            start,
            end
          };

          const available =
            aircraftSnapshot.docs
              .map(doc => ({
                ...doc.data(),
                id: doc.id
              }))
              .filter(aircraft =>
                aircraftAvailable(
                  aircraft,
                  flight
                ) &&
                !reservations.some(
                  reservation =>
                    reservationConflict(
                      reservation,
                      aircraft.id,
                      start,
                      end,
                      now
                    )
                )
              );

          if (
            available.length < quote.helicopters
          ) {
            throw appError(
              "This flight is not currently available for instant booking. Please try another schedule or contact us.",
              409
            );
          }

          const helicopterIds = available
            .slice(0, quote.helicopters)
            .map(aircraft => aircraft.id);

          transaction.create(
            bookingRef,
            {
              reference,

              accessTokenHash:
                tokenHash(accessToken),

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

              ...quote,

              helicopterIds,

              start,
              end,
              expiresAt,

              bookingMode:
                "instant_booking",

              bookingStatus:
                "availability_approved",

              paymentStatus:
                "unpaid",

              createdAt:
                FieldValue.serverTimestamp(),

              updatedAt:
                FieldValue.serverTimestamp()
            }
          );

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
            accessToken,
            amount: quote.amount,
            currency: "KES",
            expiresAt,

            bookingStatus:
              "availability_approved",

            paymentStatus:
              "unpaid",

            paymentAllowed:
              process.env.PAYMENTS_ENABLED ===
                "true"
          };
        }
      );

      res.set("Cache-Control", "no-store");

      return res.status(201).json({
        success: true,
        ...result
      });

    } catch (error) {
      return sendError(res, error);
    }
  }
);

// ========================================
// CHECK BOOKING STATUS
// ========================================

app.post(
  "/api/booking/status",
  paymentLimiter,
  async (req, res) => {
    try {
      const body = req.body || {};

      const reference = validateReference(
        body.reference
      );

      const snapshot = await getDb()
        .collection("bookings")
        .doc(reference)
        .get();

      if (!snapshot.exists) {
        throw appError(
          "Booking not found.",
          404
        );
      }

      const booking = snapshot.data();

      authorizeBooking(
        booking,
        body.accessToken
      );

      const paymentAllowed =
        process.env.BOOKINGS_ENABLED === "true" &&
        process.env.PAYMENTS_ENABLED === "true" &&
        booking.bookingMode === "instant_booking" &&
        booking.bookingStatus ===
          "availability_approved" &&
        booking.paymentStatus === "unpaid" &&
        validAircraftIds(booking) &&
        booking.expiresAt > Date.now() &&
        booking.start > Date.now();

      res.set("Cache-Control", "no-store");

      return res.json({
        success: true,
        reference,
        amount: booking.amount,
        currency: booking.currency,

        bookingStatus:
          booking.bookingStatus,

        paymentStatus:
          booking.paymentStatus,

        paymentAllowed
      });

    } catch (error) {
      return sendError(res, error);
    }
  }
);

// ========================================
// AUTOMATIC MPESA STK PUSH
// ========================================

app.post(
  "/api/payment/initiate",
  paymentLimiter,
  async (req, res) => {
    let bookingRef = null;
    let paymentClaimed = false;

    try {
      if (
        process.env.BOOKINGS_ENABLED !== "true" ||
        process.env.PAYMENTS_ENABLED !== "true"
      ) {
        throw appError(
          "Online payments are temporarily unavailable.",
          503
        );
      }

      if (!process.env.ZETUPAY_SECRET_KEY) {
        throw appError(
          "Payment service unavailable.",
          503
        );
      }

      const body = req.body || {};

      const reference = validateReference(
        body.reference
      );

      const db = getDb();

      bookingRef = db
        .collection("bookings")
        .doc(reference);

      const lockRef = db
        .collection("_system")
        .doc("availability_lock");

      const booking = await db.runTransaction(
        async transaction => {
          await transaction.get(lockRef);

          const snapshot =
            await transaction.get(bookingRef);

          if (!snapshot.exists) {
            throw appError(
              "Booking not found.",
              404
            );
          }

          const data = snapshot.data();

          authorizeBooking(
            data,
            body.accessToken
          );

          if (
            data.bookingMode !== "instant_booking" ||
            data.bookingStatus !==
              "availability_approved" ||
            data.paymentStatus !== "unpaid"
          ) {
            throw appError(
              "Booking unavailable or payment already requested.",
              409
            );
          }

          if (
            data.expiresAt <= Date.now() ||
            data.start <= Date.now()
          ) {
            throw appError(
              "Your reservation has expired.",
              409
            );
          }

          const quote = calculatePrice(
            data.duration,
            data.seats,
            data.bookingType
          );

          if (
            data.amount !== quote.amount ||
            data.amount > MAX_PAYMENT ||
            data.currency !== "KES" ||
            !normalizePhone(data.mpesaPhone) ||
            !validAircraftIds(data)
          ) {
            throw appError(
              "Booking requires verification.",
              409
            );
          }

          const reservationRefs =
            data.helicopterIds.map(
              helicopterId =>
                db.collection("reservations")
                  .doc(
                    reference + "_" + helicopterId
                  )
            );

          const aircraftRefs =
            data.helicopterIds.map(
              helicopterId =>
                db.collection("helicopters")
                  .doc(helicopterId)
            );

          const reservations = await Promise.all(
            reservationRefs.map(
              ref => transaction.get(ref)
            )
          );

          const aircraft = await Promise.all(
            aircraftRefs.map(
              ref => transaction.get(ref)
            )
          );

          for (
            let i = 0;
            i < reservations.length;
            i++
          ) {
            if (
              !reservations[i].exists ||
              !aircraft[i].exists
            ) {
              throw appError(
                "Aircraft reservation unavailable.",
                409
              );
            }

            const reserved =
              reservations[i].data();

            if (
              !reservationMatches(
                reserved,
                data,
                data.helicopterIds[i],
                "reserved"
              ) ||
              reserved.expiresAt <= Date.now() ||
              !aircraftAvailable(
                aircraft[i].data(),
                data
              )
            ) {
              throw appError(
                "Aircraft availability has changed.",
                409
              );
            }
          }

          transaction.update(
            bookingRef,
            {
              paymentStatus:
                "processing",

              paymentInitiationStatus:
                "requesting",

              paymentRequestedAt:
                FieldValue.serverTimestamp(),

              updatedAt:
                FieldValue.serverTimestamp()
            }
          );

          for (
            const reservationRef of reservationRefs
          ) {
            transaction.update(
              reservationRef,
              {
                status:
                  "payment_processing",

                updatedAt:
                  FieldValue.serverTimestamp()
              }
            );
          }

          transaction.set(
            lockRef,
            {
              updatedAt:
                FieldValue.serverTimestamp()
            },
            { merge: true }
          );

          return data;
        }
      );

      paymentClaimed = true;

      const payment = await initiateSTKPush({
        amount: booking.amount,
        phoneNumber: booking.mpesaPhone,
        reference
      });

      await db.runTransaction(
        async transaction => {
          const snapshot =
            await transaction.get(bookingRef);

          if (!snapshot.exists) {
            throw new Error(
              "Booking unavailable."
            );
          }

          const current = snapshot.data();

          if (
            current.paymentStatus === "paid"
          ) {
            return;
          }

          if (
            current.paymentStatus !== "processing"
          ) {
            throw new Error(
              "Payment requires review."
            );
          }

          transaction.update(
            bookingRef,
            {
              paymentProvider:
                "ZetuPay",

              paymentKey:
                payment.paymentKey,

              waveTransactionId:
                payment.waveTransactionId,

              checkoutRequestId:
                payment.checkoutRequestId || null,

              paymentInitiationStatus:
                "submitted",

              updatedAt:
                FieldValue.serverTimestamp()
            }
          );
        }
      );

      res.set("Cache-Control", "no-store");

      return res.json({
        success: true,
        reference,
        amount: booking.amount,
        currency: "KES",

        paymentStatus:
          "processing",

        message:
          "Check your phone for the M-Pesa payment prompt."
      });

    } catch (error) {
      if (paymentClaimed && bookingRef) {
        try {
          await getDb().runTransaction(
            async transaction => {
              const snapshot =
                await transaction.get(
                  bookingRef
                );

              if (
                snapshot.exists &&
                snapshot.data().paymentStatus !==
                  "paid"
              ) {
                transaction.update(
                  bookingRef,
                  {
                    paymentInitiationStatus:
                      "requires_review",

                    updatedAt:
                      FieldValue.serverTimestamp()
                  }
                );
              }
            }
          );

        } catch {
          console.error(
            "Payment reconciliation required."
          );
        }

        return res.status(503).json({
          success: false,

          paymentStatus:
            "requires_review",

          message:
            "Payment status is uncertain. Do not pay again. Contact support."
        });
      }

      return sendError(res, error);
    }
  }
);

// ========================================
// WEBHOOK VALIDATION
// ========================================

function authorizeWebhookBooking(
  booking,
  webhook
) {
  if (
    webhook.reference !== booking.reference ||
    webhook.amount !== booking.amount ||
    (
      webhook.currency !== null &&
      webhook.currency !== "KES"
    )
  ) {
    throw appError(
      "Webhook does not match booking.",
      409
    );
  }

  if (
    !booking.paymentKey ||
    !booking.waveTransactionId
  ) {
    throw appError(
      "Payment identifiers unavailable.",
      503
    );
  }

  if (
    webhook.waveTransactionId !==
    booking.waveTransactionId
  ) {
    throw appError(
      "Transaction identifier mismatch.",
      409
    );
  }
}

// ========================================
// AUTOMATIC PAYMENT VERIFICATION
// ========================================

async function reconcilePayment(
  reference,
  accessToken,
  authenticatedWebhook = null
) {
  const db = getDb();

  const bookingRef = db
    .collection("bookings")
    .doc(reference);

  const snapshot = await bookingRef.get();

  if (!snapshot.exists) {
    throw appError(
      "Booking not found.",
      404
    );
  }

  const booking = snapshot.data();

  if (authenticatedWebhook) {
    authorizeWebhookBooking(
      booking,
      authenticatedWebhook
    );
  } else {
    authorizeBooking(
      booking,
      accessToken
    );
  }

  if (booking.paymentStatus === "paid") {
    if (
      authenticatedWebhook &&
      booking.mpesaReceipt !==
        authenticatedWebhook.receiptNumber
    ) {
      throw appError(
        "Receipt mismatch.",
        409
      );
    }

    return {
      reference,

      paymentStatus:
        "paid",

      bookingStatus:
        booking.bookingStatus,

      amount:
        booking.amount,

      currency:
        "KES"
    };
  }

  if (
    !booking.paymentKey ||
    !booking.waveTransactionId
  ) {
    return {
      reference,

      paymentStatus:
        booking.paymentInitiationStatus ===
          "requires_review"
          ? "requires_review"
          : booking.paymentStatus,

      bookingStatus:
        booking.bookingStatus,

      amount:
        booking.amount,

      currency:
        "KES"
    };
  }

  const payment = await verifyPayment({
    paymentKey:
      booking.paymentKey,

    waveTransactionId:
      booking.waveTransactionId,

    reference,

    expectedAmount:
      booking.amount,

    expectedPhone:
      booking.mpesaPhone
  });

  if (!payment.verified) {
    if (authenticatedWebhook) {
      throw appError(
        "Payment verification pending.",
        503
      );
    }

    return {
      reference,

      paymentStatus:
        "processing",

      bookingStatus:
        booking.bookingStatus,

      message:
        "Payment has not yet been verified."
    };
  }

  if (
    authenticatedWebhook &&
    payment.receiptNumber !==
      authenticatedWebhook.receiptNumber
  ) {
    throw appError(
      "Payment receipt requires review.",
      409
    );
  }

  const lockRef = db
    .collection("_system")
    .doc("availability_lock");

  const receiptId = crypto
    .createHash("sha256")
    .update(payment.receiptNumber)
    .digest("hex");

  const paymentRef = db
    .collection("payments")
    .doc(receiptId);

  const transactionRef = db
    .collection("payment_transactions")
    .doc(
      getWebhookId(
        payment.waveTransactionId
      )
    );

  return db.runTransaction(
    async transaction => {
      await transaction.get(lockRef);

      const currentSnapshot =
        await transaction.get(bookingRef);

      if (!currentSnapshot.exists) {
        throw appError(
          "Booking unavailable.",
          409
        );
      }

      const current =
        currentSnapshot.data();

      if (authenticatedWebhook) {
        authorizeWebhookBooking(
          current,
          authenticatedWebhook
        );
      } else {
        authorizeBooking(
          current,
          accessToken
        );
      }

      if (current.paymentStatus === "paid") {
        if (
          current.mpesaReceipt !==
          payment.receiptNumber
        ) {
          throw appError(
            "Receipt requires review.",
            409
          );
        }

        return {
          reference,

          paymentStatus:
            "paid",

          bookingStatus:
            current.bookingStatus,

          amount:
            current.amount,

          currency:
            "KES"
        };
      }

      if (
        current.paymentKey !==
          payment.paymentKey ||
        current.waveTransactionId !==
          payment.waveTransactionId ||
        current.amount !== payment.amount ||
        current.currency !== "KES" ||
        payment.currency !== "KES"
      ) {
        throw appError(
          "Payment requires verification.",
          409
        );
      }

      const existingPayment =
        await transaction.get(paymentRef);

      const existingTransaction =
        await transaction.get(transactionRef);

      if (
        existingPayment.exists &&
        (
          existingPayment.data().reference !==
            reference ||
          existingPayment.data().waveTransactionId !==
            payment.waveTransactionId
        )
      ) {
        throw appError(
          "Duplicate receipt requires review.",
          409
        );
      }

      if (
        existingTransaction.exists &&
        (
          existingTransaction.data().reference !==
            reference ||
          existingTransaction.data().receiptNumber !==
            payment.receiptNumber
        )
      ) {
        throw appError(
          "Duplicate transaction requires review.",
          409
        );
      }

      const idsValid =
        validAircraftIds(current);

      const helicopterIds =
        idsValid
          ? current.helicopterIds
          : [];

      const reservationRefs =
        helicopterIds.map(
          helicopterId =>
            db.collection("reservations")
              .doc(
                reference + "_" + helicopterId
              )
        );

      const aircraftRefs =
        helicopterIds.map(
          helicopterId =>
            db.collection("helicopters")
              .doc(helicopterId)
        );

      const reservations = await Promise.all(
        reservationRefs.map(
          ref => transaction.get(ref)
        )
      );

      const aircraft = await Promise.all(
        aircraftRefs.map(
          ref => transaction.get(ref)
        )
      );

      const canConfirm =
        current.bookingMode === "instant_booking" &&
        current.bookingStatus ===
          "availability_approved" &&
        current.paymentStatus === "processing" &&
        current.start > Date.now() &&
        idsValid &&
        reservations.every(
          (reservation, index) =>
            reservation.exists &&
            reservationMatches(
              reservation.data(),
              current,
              helicopterIds[index],
              "payment_processing"
            ) &&
            aircraft[index].exists &&
            aircraftAvailable(
              aircraft[index].data(),
              current
            )
        );

      const bookingStatus = canConfirm
        ? "confirmed"
        : "paid_requires_review";

      // Save verified payment.

      transaction.set(
        paymentRef,
        {
          reference,

          provider:
            "ZetuPay",

          amount:
            payment.amount,

          currency:
            "KES",

          status:
            "verified",

          paymentKey:
            payment.paymentKey,

          waveTransactionId:
            payment.waveTransactionId,

          receiptNumber:
            payment.receiptNumber,

          verifiedAt:
            FieldValue.serverTimestamp()
        },
        { merge: true }
      );

      // Prevent duplicate processing.

      transaction.set(
        transactionRef,
        {
          reference,

          waveTransactionId:
            payment.waveTransactionId,

          receiptNumber:
            payment.receiptNumber,

          amount:
            payment.amount,

          status:
            "processed",

          source:
            authenticatedWebhook
              ? "webhook"
              : "status_check",

          processedAt:
            FieldValue.serverTimestamp()
        },
        { merge: true }
      );

      // Automatically confirm valid bookings.

      transaction.update(
        bookingRef,
        {
          paymentStatus:
            "paid",

          bookingStatus,

          paymentInitiationStatus:
            "verified",

          mpesaReceipt:
            payment.receiptNumber,

          paymentVerifiedAt:
            FieldValue.serverTimestamp(),

          updatedAt:
            FieldValue.serverTimestamp()
        }
      );

      // Finalize aircraft reservations.

      for (
        let i = 0;
        i < reservationRefs.length;
        i++
      ) {
        if (
          reservations[i].exists &&
          reservations[i].data().reference ===
            reference &&
          reservations[i].data().helicopterId ===
            helicopterIds[i]
        ) {
          transaction.update(
            reservationRefs[i],
            {
              status:
                canConfirm
                  ? "confirmed"
                  : "requires_review",

              updatedAt:
                FieldValue.serverTimestamp()
            }
          );
        }
      }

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

        paymentStatus:
          "paid",

        bookingStatus,

        amount:
          current.amount,

        currency:
          "KES"
      };
    }
  );
}

// ========================================
// CUSTOMER PAYMENT STATUS
// ========================================

app.post(
  "/api/payment/status",
  paymentLimiter,
  async (req, res) => {
    try {
      const body = req.body || {};

      const reference = validateReference(
        body.reference
      );

      const result = await reconcilePayment(
        reference,
        body.accessToken
      );

      res.set("Cache-Control", "no-store");

      return res.json({
        success: true,
        ...result
      });

    } catch (error) {
      return sendError(res, error);
    }
  }
);

// ========================================
// SECURE ZETUPAY WEBHOOK
// ========================================

app.post(
  "/api/payment/webhook",
  async (req, res) => {
    let webhook = null;

    try {
      if (!process.env.ZETUPAY_SECRET_KEY) {
        throw appError(
          "Webhook service unavailable.",
          503
        );
      }

      const signature = req.get(
        "x-zetupay-signature"
      );

      webhook = parseWebhook(
        req.rawBody,
        signature
      );

      if (webhook.ignored) {
        return res.status(200).json({
          success: true,
          ignored: true
        });
      }

      const reference = validateReference(
        webhook.reference
      );

      const result = await reconcilePayment(
        reference,
        null,
        webhook
      );

      if (result.paymentStatus !== "paid") {
        throw appError(
          "Payment verification pending.",
          503
        );
      }

      return res.status(200).json({
        success: true,
        received: true
      });

    } catch (error) {
      console.error(
        "Webhook processing failed:",
        error.status ||
        error.code ||
        "internal"
      );

      if (
        webhook &&
        !webhook.ignored &&
        webhook.waveTransactionId
      ) {
        try {
          await getDb()
            .collection("payment_reviews")
            .doc(
              getWebhookId(
                webhook.waveTransactionId
              )
            )
            .set({
              reference:
                webhook.reference,

              waveTransactionId:
                webhook.waveTransactionId,

              receiptNumber:
                webhook.receiptNumber,

              amount:
                webhook.amount,

              status:
                "reconciliation_required",

              updatedAt:
                FieldValue.serverTimestamp()
            }, { merge: true });

        } catch {
          console.error(
            "Unable to save payment review."
          );
        }
      }

      const status =
        error.status === 401
          ? 401
          : error.status === 400
            ? 400
            : 503;

      return res.status(status).json({
        success: false,

        message:
          status === 401
            ? "Invalid webhook signature."
            : status === 400
              ? "Invalid webhook request."
              : "Payment reconciliation pending."
      });
    }
  }
);

// ========================================
// SERVE WEBSITE
// ========================================

app.use(
  express.static(
    path.join(__dirname, "public")
  )
);

app.get("/booking.js", (req, res) => {
  res.sendFile(
    path.join(
      __dirname,
      "public",
      "public",
      "booking.js"
    )
  );
});

// ========================================
// UNKNOWN API ROUTES
// ========================================

app.use("/api", (req, res) => {
  return res.status(404).json({
    success: false,
    message: "Endpoint not found."
  });
});

// ========================================
// GLOBAL ERROR HANDLER
// ========================================

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  return sendError(res, error);
});

// ========================================
// START EXPRESS SERVER
// ========================================

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(
      `Aviation Nation Kenya running on port ${PORT}`
    );
  });
}

// ========================================
// EXPORT FOR VERCEL
// ========================================

module.exports = app;
