
"use strict";

// ========================================
// FLIGHT PRICES
// ========================================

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

const MAX_PASSENGERS = 40;
const MAX_PAYMENT = 250000;

const POLL_INTERVAL = 10000;
const POLL_DURATION = 180000;

const STORAGE_KEY = "ank_pending_booking";

// ========================================
// HTML ELEMENTS
// ========================================

const form =
  document.getElementById("bookingForm");

const bookingType =
  document.getElementById("bookingType");

const duration =
  document.getElementById("duration");

const seats =
  document.getElementById("seats");

const passengers =
  document.getElementById("passengers");

const totalAmount =
  document.getElementById("totalAmount");

const helicopterCount =
  document.getElementById("helicopterCount");

const flightDate =
  document.getElementById("flightDate");

const flightTime =
  document.getElementById("flightTime");

const submitButton =
  document.getElementById("submitButton");

const message =
  document.getElementById("message");

let submitting = false;
let pendingBooking = null;
let polling = false;

// ========================================
// CURRENCY FORMAT
// ========================================

function money(amount) {
  return "KSh " +
    Number(amount).toLocaleString("en-KE");
}

// ========================================
// KENYA DATE
// ========================================

function kenyaToday() {
  const parts = new Intl.DateTimeFormat(
    "en-GB",
    {
      timeZone: "Africa/Nairobi",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }
  ).formatToParts(new Date());

  const values = {};

  parts.forEach((part) => {
    values[part.type] = part.value;
  });

  return (
    values.year + "-" +
    values.month + "-" +
    values.day
  );
}

flightDate.min = kenyaToday();

// ========================================
// CALCULATE BOOKING PRICE
// ========================================

function calculateTotal() {
  const count = Number(seats.value);
  const minutes = Number(duration.value);
  const type = bookingType.value;

  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_PASSENGERS ||
    !Object.hasOwn(PRICES, minutes) ||
    !["individual", "private"].includes(type)
  ) {
    return null;
  }

  const helicopters = Math.ceil(count / 4);

  const amount =
    type === "private"
      ? PRIVATE_PRICES[minutes] * helicopters
      : PRICES[minutes] * count;

  return {
    amount,
    helicopters,
    count,
    minutes,
    type
  };
}

// ========================================
// UPDATE PRICE DISPLAY
// ========================================

function updateTotal() {
  const quote = calculateTotal();

  if (!quote) {
    totalAmount.textContent =
      "Invalid selection";

    helicopterCount.textContent =
      "Select between 1 and 40 passengers.";

    return;
  }

  totalAmount.textContent =
    money(quote.amount);

  helicopterCount.textContent =
    quote.helicopters +
    (
      quote.helicopters === 1
        ? " helicopter estimated"
        : " helicopters estimated"
    );

  if (quote.amount > MAX_PAYMENT) {
    helicopterCount.textContent +=
      " — Contact us for larger bookings.";
  }
}

// ========================================
// PASSENGER MANIFEST
// ========================================

function renderPassengers() {
  const previousNames = Array.from(
    passengers.querySelectorAll("input")
  ).map((input) => input.value);

  passengers.replaceChildren();

  const count = Number(seats.value);

  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_PASSENGERS
  ) {
    return;
  }

  for (let index = 0; index < count; index++) {
    const container =
      document.createElement("div");

    container.className = "passenger";

    const heading =
      document.createElement("h4");

    heading.textContent =
      "Passenger " + (index + 1);

    const label =
      document.createElement("label");

    label.textContent = "Full Name";
    label.htmlFor = "passenger-" + index;

    const input =
      document.createElement("input");

    input.type = "text";
    input.id = "passenger-" + index;
    input.name = "passengerName";

    input.placeholder =
      "Enter passenger full name";

    input.required = true;
    input.maxLength = 120;

    input.value =
      previousNames[index] || "";

    container.appendChild(heading);
    container.appendChild(label);
    container.appendChild(input);

    passengers.appendChild(container);
  }
}

// ========================================
// NORMALIZE KENYAN PHONE NUMBERS
// ========================================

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

// ========================================
// STATUS MESSAGES
// ========================================

function showMessage(text, type = "info") {
  message.textContent = text;

  message.style.whiteSpace = "pre-line";

  message.style.background =
    type === "error"
      ? "#fff1f2"
      : type === "success"
        ? "#effaf2"
        : "#edf2f7";

  message.style.color =
    type === "error"
      ? "#991b1b"
      : type === "success"
        ? "#166534"
        : "#132b42";
}

function setButton(text, disabled) {
  submitButton.textContent = text;
  submitButton.disabled = disabled;
}

// ========================================
// LOCK BOOKING FORM
// ========================================

function lockForm(locked) {
  form.querySelectorAll(
    "input, select, textarea"
  ).forEach((element) => {
    element.disabled = locked;
  });
}

// ========================================
// PACKAGE BUTTONS
// ========================================

document.querySelectorAll("[data-duration]")
  .forEach((button) => {
    button.addEventListener("click", () => {
      if (submitting || pendingBooking) {
        return;
      }

      bookingType.value = "individual";
      duration.value = button.dataset.duration;

      updateTotal();
    });
  });

document.getElementById("privateButton")
  .addEventListener("click", () => {
    if (submitting || pendingBooking) {
      return;
    }

    bookingType.value = "private";
    duration.value = "60";
    seats.value = "3";

    renderPassengers();
    updateTotal();
  });

bookingType.addEventListener(
  "change",
  updateTotal
);

duration.addEventListener(
  "change",
  updateTotal
);

seats.addEventListener("input", () => {
  renderPassengers();
  updateTotal();
});

// ========================================
// VALIDATE FLIGHT SCHEDULE
// ========================================

function validSchedule() {
  if (
    !flightDate.value ||
    !flightTime.value
  ) {
    return false;
  }

  const start = new Date(
    flightDate.value +
    "T" +
    flightTime.value +
    ":00+03:00"
  ).getTime();

  return (
    Number.isFinite(start) &&
    start > Date.now()
  );
}

// ========================================
// API REQUEST
// ========================================

async function apiRequest(url, data) {
  const controller =
    new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, 30000);

  try {
    const response = await fetch(url, {
      method: "POST",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify(data),

      signal: controller.signal,
      cache: "no-store"
    });

    let result;

    try {
      result = await response.json();

    } catch {
      const error = new Error(
        "The server response could not be verified."
      );

      error.uncertain = true;

      throw error;
    }

    if (
      !response.ok ||
      result.success !== true
    ) {
      const error = new Error(
        result.message ||
        "Unable to complete your request."
      );

      error.status = response.status;
      error.result = result;

      throw error;
    }

    return result;

  } finally {
    clearTimeout(timeout);
  }
}

// ========================================
// SAVE PENDING BOOKING
// ========================================

function savePendingBooking(booking) {
  pendingBooking = booking;

  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(booking)
    );

  } catch {
    // Continue with in-memory state.
  }
}

function clearPendingBooking() {
  pendingBooking = null;

  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable.
  }
}

function restorePendingBooking() {
  try {
    const saved =
      sessionStorage.getItem(STORAGE_KEY);

    if (!saved) {
      return null;
    }

    const booking = JSON.parse(saved);

    if (
      !booking ||
      !/^ANK-[a-f0-9-]{36}$/i.test(
        booking.reference
      ) ||
      !/^[a-f0-9]{64}$/.test(
        booking.accessToken
      ) ||
      !Number.isInteger(booking.amount) ||
      booking.amount < 1 ||
      booking.amount > MAX_PAYMENT
    ) {
      return null;
    }

    return booking;

  } catch {
    return null;
  }
}

// ========================================
// PAYMENT STATUS
// ========================================

async function checkPaymentStatus() {
  if (!pendingBooking) {
    return null;
  }

  return apiRequest(
    "/api/payment/status",
    {
      reference:
        pendingBooking.reference,

      accessToken:
        pendingBooking.accessToken
    }
  );
}

// ========================================
// VERIFIED PAYMENT DISPLAY
// ========================================

function showVerifiedPayment(result) {
  const reference = result.reference;

  const amount =
    result.amount ||
    pendingBooking.amount;

  if (
    result.bookingStatus ===
    "paid_requires_review"
  ) {
    showMessage(
      "PAYMENT RECEIVED — REVIEW REQUIRED\n\n" +
      "Booking Reference: " + reference +
      "\nAmount: " + money(amount) +
      "\n\nYour payment has been verified, " +
      "but your flight requires further review. " +
      "Do not make another payment.\n\n" +
      "Contact: avationnationkenya@gmail.com",
      "info"
    );

    setButton("Payment Received", true);

  } else {
    showMessage(
      "PAYMENT SUCCESSFUL\n\n" +
      "Booking Reference: " + reference +
      "\nAmount Paid: " + money(amount) +
      "\n\nYour M-Pesa payment has been verified. " +
      "Your flight is awaiting final operator confirmation.",
      "success"
    );

    setButton("Payment Successful", true);
  }

  lockForm(true);
  clearPendingBooking();
}

// ========================================
// PAYMENT STATUS POLLING
// ========================================

async function pollPayment() {
  if (polling || !pendingBooking) {
    return;
  }

  polling = true;

  const startedAt = Date.now();

  setButton("Verifying Payment...", true);

  try {
    while (
      pendingBooking &&
      Date.now() - startedAt < POLL_DURATION
    ) {
      try {
        const result =
          await checkPaymentStatus();

        if (
          result &&
          result.paymentStatus === "paid"
        ) {
          showVerifiedPayment(result);
          return;
        }

        if (
          result &&
          result.paymentStatus ===
            "requires_review"
        ) {
          showMessage(
            "PAYMENT REQUIRES REVIEW\n\n" +
            "Booking Reference: " +
            pendingBooking.reference +
            "\n\nDo not pay again. " +
            "Contact avationnationkenya@gmail.com.",
            "error"
          );

          setButton(
            "Check Payment Status",
            false
          );

          return;
        }

        if (
          result &&
          result.paymentStatus === "unpaid"
        ) {
          showMessage(
            "Payment has not been verified.\n\n" +
            "Booking Reference: " +
            pendingBooking.reference +
            "\n\nDo not submit another booking " +
            "until the previous request is resolved.",
            "info"
          );

          setButton(
            "Check Payment Status",
            false
          );

          return;
        }

        showMessage(
          "WAITING FOR PAYMENT VERIFICATION\n\n" +
          "Booking Reference: " +
          pendingBooking.reference +
          "\nAmount: " +
          money(pendingBooking.amount) +
          "\n\nCheck your phone for the M-Pesa prompt. " +
          "Enter your PIN only on your phone's " +
          "official M-Pesa prompt.",
          "info"
        );

      } catch {
        showMessage(
          "Waiting for payment verification.\n\n" +
          "Booking Reference: " +
          pendingBooking.reference +
          "\n\nDo not make another payment.",
          "info"
        );
      }

      await new Promise((resolve) => {
        setTimeout(resolve, POLL_INTERVAL);
      });
    }

    if (pendingBooking) {
      showMessage(
        "PAYMENT VERIFICATION PENDING\n\n" +
        "Booking Reference: " +
        pendingBooking.reference +
        "\n\nIf you have already paid, do not pay again. " +
        "Use Check Payment Status below or contact support.",
        "info"
      );

      setButton(
        "Check Payment Status",
        false
      );
    }

  } finally {
    polling = false;
  }
}

// ========================================
// INITIATE MPESA PAYMENT
// ========================================

async function requestPayment() {
  if (!pendingBooking) {
    return;
  }

  setButton("Sending M-Pesa Prompt...", true);

  showMessage(
    "Requesting M-Pesa payment...\n\n" +
    "Booking Reference: " +
    pendingBooking.reference +
    "\nAmount: " +
    money(pendingBooking.amount)
  );

  try {
    const result = await apiRequest(
      "/api/payment/initiate",
      {
        reference:
          pendingBooking.reference,

        accessToken:
          pendingBooking.accessToken
      }
    );

    if (
      result.reference !==
        pendingBooking.reference ||
      Number(result.amount) !==
        pendingBooking.amount ||
      result.currency !== "KES"
    ) {
      throw new Error(
        "Payment response requires verification."
      );
    }

    showMessage(
      "M-PESA PAYMENT REQUESTED\n\n" +
      "Booking Reference: " +
      pendingBooking.reference +
      "\nAmount: " +
      money(pendingBooking.amount) +
      "\n\nCheck your phone for the M-Pesa prompt.",
      "info"
    );

    await pollPayment();

  } catch {
    showMessage(
      "PAYMENT REQUEST NOT CONFIRMED\n\n" +
      "Booking Reference: " +
      pendingBooking.reference +
      "\n\nDo not submit another payment. " +
      "Check your payment status or contact support.",
      "error"
    );

    setButton(
      "Check Payment Status",
      false
    );
  }
}

// ========================================
// BOOKING FORM SUBMISSION
// ========================================

form.addEventListener(
  "submit",
  async (event) => {
    event.preventDefault();

    if (submitting || polling) {
      return;
    }

    if (pendingBooking) {
      await pollPayment();
      return;
    }

    message.textContent = "";

    const quote = calculateTotal();

    if (!quote) {
      showMessage(
        "Please select valid booking details.",
        "error"
      );

      return;
    }

    if (quote.amount > MAX_PAYMENT) {
      showMessage(
        "This booking exceeds the online payment limit. " +
        "Please contact Aviation Nation Kenya.",
        "error"
      );

      return;
    }

    if (!validSchedule()) {
      showMessage(
        "Select a valid future flight date and time.",
        "error"
      );

      return;
    }

    const formData = new FormData(form);

    const phone = normalizePhone(
      formData.get("phone")
    );

    const mpesaPhone = normalizePhone(
      formData.get("mpesaPhone")
    );

    if (!phone || !mpesaPhone) {
      showMessage(
        "Enter valid Kenyan phone numbers.",
        "error"
      );

      return;
    }

    const manifest = Array.from(
      passengers.querySelectorAll("input")
    ).map((input) => ({
      name: input.value.trim()
    }));

    if (
      manifest.length !== quote.count ||
      manifest.some(
        (passenger) => !passenger.name
      )
    ) {
      showMessage(
        "Enter all passenger names.",
        "error"
      );

      return;
    }

    const booking = {
      bookingType: quote.type,
      duration: quote.minutes,
      seats: quote.count,

      flightDate: flightDate.value,
      flightTime: flightTime.value,

      pickup: String(
        formData.get("pickup") || ""
      ).trim(),

      destination: String(
        formData.get("destination") || ""
      ).trim(),

      dropoff: String(
        formData.get("dropoff") || ""
      ).trim(),

      fullName: String(
        formData.get("fullName") || ""
      ).trim(),

      email: String(
        formData.get("email") || ""
      ).trim(),

      phone,
      mpesaPhone,

      passengers: manifest,

      instructions: String(
        formData.get("instructions") || ""
      ).trim()
    };

    submitting = true;

    lockForm(true);

    setButton(
      "Checking Flight Availability...",
      true
    );

    showMessage(
      "Checking aircraft availability " +
      "for your selected route and schedule."
    );

    try {
      const result = await apiRequest(
        "/api/booking/create",
        booking
      );

      if (
        !/^ANK-[a-f0-9-]{36}$/i.test(
          result.reference || ""
        ) ||
        !/^[a-f0-9]{64}$/.test(
          result.accessToken || ""
        ) ||
        result.currency !== "KES" ||
        Number(result.amount) !== quote.amount ||
        result.bookingStatus !==
          "availability_approved" ||
        result.paymentStatus !== "unpaid"
      ) {
        const error = new Error(
          "Booking response requires verification."
        );

        error.uncertain = true;

        throw error;
      }

      savePendingBooking({
        reference: result.reference,

        accessToken: result.accessToken,

        amount: Number(result.amount),

        expiresAt: result.expiresAt
      });

      showMessage(
        "AIRCRAFT AVAILABILITY APPROVED\n\n" +
        "Booking Reference: " +
        result.reference +
        "\nAmount: " +
        money(result.amount) +
        "\n\nPreparing M-Pesa payment..."
      );

      await requestPayment();

    } catch (error) {
      if (pendingBooking) {
        showMessage(
          "Booking reserved. Payment status uncertain.\n\n" +
          "Reference: " +
          pendingBooking.reference +
          "\n\nDo not pay again.",
          "error"
        );

        setButton(
          "Check Payment Status",
          false
        );

      } else if (
        error.name === "AbortError" ||
        error instanceof TypeError ||
        error.uncertain ||
        !error.status ||
        error.status >= 500
      ) {
        showMessage(
          "The booking request could not be verified. " +
          "Contact support before submitting again.",
          "error"
        );

        setButton(
          "Verification Required",
          true
        );

      } else {
        showMessage(
          error.message ||
          "Unable to complete booking.",
          "error"
        );

        lockForm(false);

        setButton(
          "Continue to Payment",
          false
        );
      }

    } finally {
      submitting = false;
    }
  }
);

// ========================================
// INITIALIZE WEBSITE
// ========================================

document.getElementById("year")
  .textContent = new Date().getFullYear();

renderPassengers();
updateTotal();

// Restore pending booking after page refresh.

const restored = restorePendingBooking();

if (restored) {
  pendingBooking = restored;

  lockForm(true);

  showMessage(
    "PENDING BOOKING FOUND\n\n" +
    "Booking Reference: " +
    restored.reference +
    "\nAmount: " +
    money(restored.amount) +
    "\n\nCheck payment status before " +
    "making another payment.",
    "info"
  );

  setButton(
    "Check Payment Status",
    false
  );
}
