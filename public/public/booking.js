
"use strict";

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
const STORAGE_KEY = "ank_instant_booking";

const form = document.getElementById("bookingForm");
const bookingType = document.getElementById("bookingType");
const duration = document.getElementById("duration");
const seats = document.getElementById("seats");
const passengers = document.getElementById("passengers");
const totalAmount = document.getElementById("totalAmount");
const helicopterCount = document.getElementById("helicopterCount");
const flightDate = document.getElementById("flightDate");
const flightTime = document.getElementById("flightTime");
const submitButton = document.getElementById("submitButton");
const message = document.getElementById("message");
const privateButton = document.getElementById("privateButton");

let pendingBooking = null;
let busy = false;
let polling = false;

// ========================================
// CURRENCY
// ========================================

function money(amount) {
  return "KSh " + Number(amount).toLocaleString("en-KE");
}

// ========================================
// CUSTOMER MESSAGES
// ========================================

function showMessage(text, type = "info") {
  message.hidden = false;
  message.style.display = "block";
  message.style.padding = "15px";
  message.style.marginTop = "15px";
  message.style.borderRadius = "8px";
  message.style.whiteSpace = "pre-line";

  const colors = {
    success: ["#dcfce7", "#166534"],
    error: ["#fee2e2", "#991b1b"],
    info: ["#dbeafe", "#1e40af"],
    warning: ["#fef3c7", "#92400e"]
  };

  const color = colors[type] || colors.info;

  message.style.background = color[0];
  message.style.color = color[1];
  message.textContent = text;
}

// ========================================
// AUTOMATIC PRICE CALCULATION
// ========================================

function calculatePrice() {
  const minutes = Number(duration.value);
  const count = Number(seats.value);
  const type = bookingType.value;

  if (
    !Object.hasOwn(PRICES, minutes) ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_PASSENGERS ||
    !["individual", "private"].includes(type)
  ) {
    return null;
  }

  const helicopters = Math.ceil(count / 4);

  const amount = type === "private"
    ? PRIVATE_PRICES[minutes] * helicopters
    : PRICES[minutes] * count;

  return {
    duration: minutes,
    seats: count,
    bookingType: type,
    helicopters,
    amount
  };
}

function updatePrice() {
  const quote = calculatePrice();

  if (!quote) {
    totalAmount.textContent = "KSh 0";
    helicopterCount.textContent = "0";
    submitButton.disabled = true;
    return;
  }

  totalAmount.textContent = money(quote.amount);
  helicopterCount.textContent = quote.helicopters;

  if (!pendingBooking && !busy) {
    submitButton.textContent =
      "Pay & Book Flight — " + money(quote.amount);

    submitButton.disabled =
      quote.amount > MAX_PAYMENT;
  }
}

// ========================================
// PASSENGER DETAILS
// ========================================

function updatePassengers() {
  const previous = Array.from(
    passengers.querySelectorAll(
      "input[data-passenger]"
    )
  ).map(input => input.value);

  passengers.replaceChildren();

  const count = Number(seats.value);

  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_PASSENGERS
  ) {
    return;
  }

  for (let i = 0; i < count; i++) {
    const wrapper = document.createElement("div");

    wrapper.style.marginBottom = "12px";

    const label = document.createElement("label");

    label.textContent =
      "Passenger " + (i + 1) + " Full Name";

    label.htmlFor = "passenger_" + i;

    const input = document.createElement("input");

    input.type = "text";
    input.id = "passenger_" + i;
    input.placeholder = "Enter passenger full name";
    input.required = true;
    input.maxLength = 120;
    input.dataset.passenger = String(i);
    input.value = previous[i] || "";

    wrapper.append(label, input);
    passengers.appendChild(wrapper);
  }
}

// ========================================
// PHONE NUMBER VALIDATION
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
// FLIGHT DATE VALIDATION
// ========================================

function kenyaToday() {
  return new Date(
    Date.now() + 3 * 60 * 60 * 1000
  ).toISOString().slice(0, 10);
}

flightDate.min = kenyaToday();

function validFlightTime(date, time) {
  const timestamp = new Date(
    date + "T" + time + ":00+03:00"
  ).getTime();

  return Number.isFinite(timestamp) &&
    timestamp > Date.now();
}

// ========================================
// API CONNECTION
// ========================================

async function api(endpoint, payload) {
  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    30000
  );

  try {
    const response = await fetch(endpoint, {
      method: "POST",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store"
    });

    let result;

    try {
      result = await response.json();
    } catch {
      throw new Error(
        "The server returned an invalid response."
      );
    }

    if (!response.ok || !result.success) {
      const error = new Error(
        result.message || "Request unsuccessful."
      );

      error.status = response.status;
      error.paymentStatus = result.paymentStatus;

      throw error;
    }

    return result;

  } finally {
    clearTimeout(timeout);
  }
}

// ========================================
// BOOKING SESSION
// ========================================

function saveBooking() {
  if (!pendingBooking) {
    return;
  }

  try {
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(pendingBooking)
    );
  } catch {
    showMessage(
      "Keep this page open to check your payment.",
      "warning"
    );
  }
}

function clearBooking() {
  pendingBooking = null;

  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage may be unavailable.
  }
}

function lockForm(locked) {
  form.querySelectorAll(
    "input, select, textarea, button"
  ).forEach(element => {
    if (element !== submitButton) {
      element.disabled = locked;
    }
  });
}

function bookingCredentials() {
  return {
    reference: pendingBooking.reference,
    accessToken: pendingBooking.accessToken
  };
}

// ========================================
// SUCCESSFUL BOOKING
// ========================================

function displayPaid(result) {
  pendingBooking.stage = "paid";
  saveBooking();

  lockForm(true);

  if (result.bookingStatus === "confirmed") {
    showMessage(
      "PAYMENT SUCCESSFUL!\n\n" +
      "Your helicopter booking is confirmed.\n\n" +
      "Booking Reference: " +
      pendingBooking.reference + "\n" +
      "Amount Paid: " +
      money(pendingBooking.amount) + "\n\n" +
      "Please save your booking reference.\n" +
      "Thank you for choosing Aviation Nation Kenya.",
      "success"
    );

    submitButton.textContent = "Booking Confirmed";

  } else {
    showMessage(
      "Your payment has been verified.\n\n" +
      "Your flight requires further reconciliation.\n" +
      "Do not make another payment.\n\n" +
      "Booking Reference: " +
      pendingBooking.reference,
      "warning"
    );

    submitButton.textContent = "Payment Received";
  }

  submitButton.disabled = true;
}

// ========================================
// AUTOMATIC PAYMENT VERIFICATION
// ========================================

async function checkPayment() {
  const result = await api(
    "/api/payment/status",
    bookingCredentials()
  );

  if (result.paymentStatus === "paid") {
    displayPaid(result);
    return true;
  }

  if (result.paymentStatus === "requires_review") {
    showMessage(
      "Your payment is being reconciled.\n" +
      "Do not pay again.\n\n" +
      "Booking Reference: " +
      pendingBooking.reference,
      "warning"
    );

    return true;
  }

  return false;
}

async function pollPayment() {
  if (polling || !pendingBooking) {
    return;
  }

  polling = true;

  submitButton.disabled = true;
  submitButton.textContent = "Verifying Payment...";

  try {
    for (let attempt = 0; attempt < 18; attempt++) {
      await new Promise(resolve =>
        setTimeout(resolve, 10000)
      );

      try {
        const completed = await checkPayment();

        if (completed) {
          return;
        }

      } catch {
        // Continue checking without requesting
        // another M-Pesa payment.
      }
    }

    showMessage(
      "Payment confirmation is still pending.\n\n" +
      "Do not make another payment.\n" +
      "Use Check Payment Status below.\n\n" +
      "Booking Reference: " +
      pendingBooking.reference,
      "warning"
    );

  } finally {
    polling = false;

    if (
      pendingBooking &&
      pendingBooking.stage !== "paid"
    ) {
      submitButton.disabled = false;
      submitButton.textContent = "Check Payment Status";
    }
  }
}

// ========================================
// AUTOMATIC MPESA STK PUSH
// ========================================

async function initiatePayment() {
  const status = await api(
    "/api/booking/status",
    bookingCredentials()
  );

  if (status.paymentStatus === "paid") {
    await checkPayment();
    return;
  }

  if (status.paymentStatus === "processing") {
    pendingBooking.stage = "payment";
    saveBooking();
    await pollPayment();
    return;
  }

  if (
    status.amount !== pendingBooking.amount ||
    status.currency !== "KES" ||
    status.bookingStatus !== "availability_approved"
  ) {
    throw new Error(
      "Booking details require verification."
    );
  }

  if (!status.paymentAllowed) {
    showMessage(
      "Online payments are currently unavailable " +
      "or your reservation has expired. No new " +
      "payment has been requested.",
      "warning"
    );

    submitButton.textContent = "Check Reservation";
    return;
  }

  pendingBooking.stage = "payment";
  saveBooking();

  submitButton.disabled = true;
  submitButton.textContent = "Sending M-Pesa Prompt...";

  showMessage(
    "Your aircraft reservation is ready.\n" +
    "Sending the M-Pesa payment request...",
    "info"
  );

  try {
    await api(
      "/api/payment/initiate",
      bookingCredentials()
    );

    showMessage(
      "M-PESA PAYMENT REQUEST SENT\n\n" +
      "Check your phone and enter your M-Pesa PIN " +
      "on the official M-Pesa prompt.\n\n" +
      "Amount: " + money(pendingBooking.amount) + "\n" +
      "Reference: " + pendingBooking.reference + "\n\n" +
      "Your booking will be confirmed automatically " +
      "after successful payment verification.",
      "info"
    );

  } catch {
    showMessage(
      "The payment request could not be confirmed.\n" +
      "Do not request another payment until the " +
      "current transaction has been checked.\n\n" +
      "Reference: " + pendingBooking.reference,
      "warning"
    );
  }

  await pollPayment();
}

// ========================================
// CREATE INSTANT BOOKING
// ========================================

async function createBooking() {
  if (!form.reportValidity()) {
    return;
  }

  const quote = calculatePrice();

  if (!quote) {
    throw new Error("Select a valid flight package.");
  }

  if (quote.amount > MAX_PAYMENT) {
    throw new Error(
      "This booking exceeds the online payment limit."
    );
  }

  const data = new FormData(form);

  const phone = normalizePhone(data.get("phone"));
  const mpesaPhone = normalizePhone(
    data.get("mpesaPhone")
  );

  if (!phone || !mpesaPhone) {
    throw new Error(
      "Enter valid Kenyan phone numbers."
    );
  }

  if (
    !validFlightTime(
      flightDate.value,
      flightTime.value
    )
  ) {
    throw new Error(
      "Please select a future flight date and time."
    );
  }

  const passengerList = Array.from(
    passengers.querySelectorAll(
      "input[data-passenger]"
    )
  ).map(input => ({
    name: input.value.trim()
  }));

  if (
    passengerList.length !== quote.seats ||
    passengerList.some(passenger => !passenger.name)
  ) {
    throw new Error(
      "Please enter all passenger names."
    );
  }

  const payload = {
    duration: quote.duration,
    seats: quote.seats,
    bookingType: quote.bookingType,

    fullName: String(
      data.get("fullName") || ""
    ).trim(),

    email: String(
      data.get("email") || ""
    ).trim(),

    phone,
    mpesaPhone,

    pickup: String(
      data.get("pickup") || ""
    ).trim(),

    destination: String(
      data.get("destination") || ""
    ).trim(),

    dropoff: String(
      data.get("dropoff") || ""
    ).trim(),

    flightDate: flightDate.value,
    flightTime: flightTime.value,

    instructions: String(
      data.get("instructions") || ""
    ).trim(),

    passengers: passengerList
  };

  submitButton.disabled = true;
  submitButton.textContent = "Reserving Your Flight...";

  showMessage(
    "Checking aircraft availability and reserving " +
    "your flight...",
    "info"
  );

  const result = await api(
    "/api/booking/create",
    payload
  );

  if (
    typeof result.reference !== "string" ||
    !/^ANK-[a-f0-9-]{36}$/i.test(result.reference) ||
    typeof result.accessToken !== "string" ||
    !/^[a-f0-9]{64}$/.test(result.accessToken) ||
    result.amount !== quote.amount ||
    result.currency !== "KES" ||
    result.bookingStatus !== "availability_approved" ||
    result.paymentStatus !== "unpaid"
  ) {
    throw new Error(
      "The reservation response could not be verified. " +
      "No payment has been requested."
    );
  }

  pendingBooking = {
    reference: result.reference,
    accessToken: result.accessToken,
    amount: result.amount,
    expiresAt: result.expiresAt,
    stage: "reserved"
  };

  saveBooking();
  lockForm(true);

  if (!result.paymentAllowed) {
    showMessage(
      "Aircraft reserved successfully.\n\n" +
      "Online payments are currently disabled.\n" +
      "No money has been requested.\n\n" +
      "Reference: " + result.reference,
      "warning"
    );

    submitButton.textContent = "Check Reservation";
    return;
  }

  // Automatically initiate M-Pesa.
  // No manual approval or additional checkout screen.

  await initiatePayment();
}

// ========================================
// BOOKING FORM SUBMISSION
// ========================================

form.addEventListener("submit", async event => {
  event.preventDefault();

  if (busy || polling) {
    return;
  }

  busy = true;
  submitButton.disabled = true;

  try {
    if (!pendingBooking) {
      await createBooking();

    } else if (pendingBooking.stage === "reserved") {
      if (pendingBooking.expiresAt <= Date.now()) {
        clearBooking();
        lockForm(false);

        showMessage(
          "Your unpaid reservation has expired. " +
          "Please submit a new booking.",
          "warning"
        );

        return;
      }

      await initiatePayment();

    } else if (pendingBooking.stage === "payment") {
      const completed = await checkPayment();

      if (!completed) {
        await pollPayment();
      }

    } else if (pendingBooking.stage === "paid") {
      await checkPayment();
    }

  } catch (error) {
    showMessage(
      error.message ||
      "Unable to complete the request.",
      "error"
    );

  } finally {
    busy = false;

    if (!pendingBooking) {
      lockForm(false);
      updatePrice();

    } else if (pendingBooking.stage !== "paid") {
      submitButton.disabled = false;

      submitButton.textContent =
        pendingBooking.stage === "payment"
          ? "Check Payment Status"
          : "Check Reservation";
    }
  }
});

// ========================================
// LIVE PRICE UPDATES
// ========================================

duration.addEventListener("change", updatePrice);

bookingType.addEventListener("change", updatePrice);

seats.addEventListener("input", () => {
  updatePassengers();
  updatePrice();
});

if (privateButton) {
  privateButton.addEventListener("click", () => {
    if (pendingBooking) {
      return;
    }

    bookingType.value = "private";

    updatePrice();

    form.scrollIntoView({
      behavior: "smooth"
    });
  });
}

// ========================================
// RESTORE EXISTING BOOKING
// ========================================

async function restoreBooking() {
  try {
    const stored = sessionStorage.getItem(
      STORAGE_KEY
    );

    if (!stored) {
      return;
    }

    const saved = JSON.parse(stored);

    if (
      !saved ||
      typeof saved.reference !== "string" ||
      !/^ANK-[a-f0-9-]{36}$/i.test(saved.reference) ||
      typeof saved.accessToken !== "string" ||
      !/^[a-f0-9]{64}$/.test(saved.accessToken) ||
      !Number.isInteger(saved.amount) ||
      !["reserved", "payment", "paid"].includes(
        saved.stage
      )
    ) {
      return;
    }

    pendingBooking = saved;

    if (
      saved.stage === "reserved" &&
      saved.expiresAt <= Date.now()
    ) {
      clearBooking();
      return;
    }

    lockForm(true);

    totalAmount.textContent = money(saved.amount);

    showMessage(
      "Existing booking recovered.\n\n" +
      "Reference: " + saved.reference + "\n" +
      "Amount: " + money(saved.amount),
      "info"
    );

    submitButton.textContent =
      saved.stage === "reserved"
        ? "Check Reservation"
        : "Check Payment Status";

    if (saved.stage === "paid") {
      await checkPayment();
    }

  } catch {
    if (pendingBooking) {
      showMessage(
        "Unable to recover the current booking status. " +
        "Do not make another payment.",
        "warning"
      );
    }
  }
}

// ========================================
// INITIALIZE WEBSITE
// ========================================

const year = document.getElementById("year");

if (year) {
  year.textContent = new Date().getFullYear();
}

seats.min = "1";
seats.max = String(MAX_PASSENGERS);

updatePassengers();
updatePrice();
restoreBooking();
