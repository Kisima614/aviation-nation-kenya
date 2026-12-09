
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

const BUSINESS_EMAIL =
  "avationnationkenya@gmail.com";

const MAX_PASSENGERS = 40;
const MAX_PAYMENT = 250000;

const TERMS_VERSION = "payment-first-v1";
const STORAGE_KEY = "ank_payment_first";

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
  return "KSh " +
    Number(amount).toLocaleString("en-KE");
}

// ========================================
// DISPLAY MESSAGES
// ========================================

function showMessage(text, type = "info") {
  message.hidden = false;
  message.style.display = "block";
  message.style.padding = "16px";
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
// BOOKING AND REFUND CONDITIONS
// ========================================

const termsCheckbox =
  form.querySelector('input[name="terms"]') ||
  form.querySelector('input[type="checkbox"]');

let termsNotice = null;

if (termsCheckbox) {
  termsCheckbox.required = true;
  termsCheckbox.checked = false;

  termsNotice = document.createElement("div");

  termsNotice.style.padding = "15px";
  termsNotice.style.margin = "15px 0";
  termsNotice.style.borderRadius = "8px";
  termsNotice.style.background = "#fff7df";
  termsNotice.style.color = "#664b12";
  termsNotice.style.lineHeight = "1.6";

  termsNotice.textContent =
    "IMPORTANT BOOKING CONDITIONS: " +
    "Payment does not confirm flight availability. " +
    "After payment, contact " + BUSINESS_EMAIL +
    " with your booking reference to confirm your flight. " +
    "A full refund will be provided if your requested " +
    "flight cannot be fulfilled. By ticking the checkbox, " +
    "you agree to these conditions.";

  const termsLabel =
    termsCheckbox.closest("label");

  const anchor =
    termsLabel || termsCheckbox;

  anchor.parentNode.insertBefore(
    termsNotice,
    anchor
  );

} else {
  submitButton.disabled = true;

  showMessage(
    "Booking conditions are unavailable. " +
    "Payment cannot proceed.",
    "error"
  );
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

  const amount =
    type === "private"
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

  totalAmount.textContent =
    money(quote.amount);

  helicopterCount.textContent =
    quote.helicopters;

  if (!pendingBooking && !busy) {
    submitButton.textContent =
      "Pay & Submit Booking — " +
      money(quote.amount);

    submitButton.disabled =
      !termsCheckbox ||
      !termsNotice ||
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
    const wrapper =
      document.createElement("div");

    wrapper.style.marginBottom = "12px";

    const label =
      document.createElement("label");

    label.textContent =
      "Passenger " + (i + 1) + " Full Name";

    label.htmlFor = "passenger_" + i;

    const input =
      document.createElement("input");

    input.type = "text";
    input.id = "passenger_" + i;
    input.placeholder =
      "Enter passenger full name";

    input.required = true;
    input.maxLength = 120;
    input.dataset.passenger = String(i);
    input.value = previous[i] || "";

    wrapper.append(label, input);
    passengers.appendChild(wrapper);
  }
}

// ========================================
// PHONE VALIDATION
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
// FLIGHT DATE
// ========================================

function kenyaToday() {
  return new Date(
    Date.now() + 10800000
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
        "Invalid server response."
      );
    }

    if (!response.ok || !result.success) {
      const error = new Error(
        result.message ||
        "Request unsuccessful."
      );

      error.status = response.status;
      error.paymentStatus =
        result.paymentStatus;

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

  sessionStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(pendingBooking)
  );
}

function clearBooking() {
  sessionStorage.removeItem(STORAGE_KEY);
  pendingBooking = null;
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
// EMAIL CONFIRMATION LINK
// ========================================

function addEmailLink(result) {
  const subject =
    "Flight Availability Confirmation - " +
    pendingBooking.reference;

  const body =
    "Hello Aviation Nation Kenya,\n\n" +
    "I have completed payment for my booking.\n\n" +
    "Booking reference: " +
    pendingBooking.reference + "\n" +
    "Amount paid: " +
    money(pendingBooking.amount) + "\n" +
    "M-Pesa receipt: " +
    (result.receiptNumber || "See payment record") +
    "\n\nPlease confirm my requested flight availability.\n\n" +
    "Thank you.";

  const link =
    document.createElement("a");

  link.href =
    "mailto:" + BUSINESS_EMAIL +
    "?subject=" + encodeURIComponent(subject) +
    "&body=" + encodeURIComponent(body);

  link.textContent =
    "Email Us to Confirm Flight Availability";

  link.style.display = "block";
  link.style.marginTop = "20px";
  link.style.padding = "15px";
  link.style.background = "#0d1828";
  link.style.color = "#ffffff";
  link.style.borderRadius = "8px";
  link.style.textAlign = "center";
  link.style.textDecoration = "none";
  link.style.fontWeight = "bold";

  message.appendChild(link);
}

// ========================================
// SUCCESSFUL PAYMENT
// ========================================

function displayPaid(result) {
  pendingBooking.stage = "paid";

  try {
    saveBooking();
  } catch {
    // Payment remains recorded on the server.
  }

  lockForm(true);

  const reviewRequired =
    result.bookingStatus === "paid_requires_review";

  showMessage(
    "PAYMENT SUCCESSFUL!\n\n" +

    "Thank you for choosing Aviation Nation Kenya.\n\n" +

    "Booking Reference:\n" +
    pendingBooking.reference + "\n\n" +

    "Amount Paid: " +
    money(pendingBooking.amount) + "\n\n" +

    "M-Pesa Receipt: " +
    (result.receiptNumber || "Recorded") + "\n\n" +

    "Payment Status: PAID\n\n" +

    "Flight Status: " +
    (reviewRequired
      ? "Requires review"
      : "Awaiting availability confirmation") +

    "\n\nYour flight is not yet confirmed.\n\n" +

    "Please email " + BUSINESS_EMAIL +
    " with your booking reference to confirm availability.\n\n" +

    "A full refund will be provided if your requested " +
    "flight cannot be fulfilled.\n\n" +

    "Please save your booking reference.",

    reviewRequired ? "warning" : "success"
  );

  addEmailLink(result);

  submitButton.textContent =
    "Payment Received";

  submitButton.disabled = true;
}

// ========================================
// PAYMENT STATUS
// ========================================

async function checkPayment() {
  const result = await api(
    "/api/payment/status",
    bookingCredentials()
  );

  if (result.paymentStatus === "paid") {
    if (
      result.reference !== pendingBooking.reference ||
      result.amount !== pendingBooking.amount ||
      result.currency !== "KES"
    ) {
      throw new Error(
        "Payment details require verification."
      );
    }

    displayPaid(result);
    return true;
  }

  if (result.paymentStatus === "requires_review") {
    showMessage(
      "Your payment requires reconciliation.\n\n" +
      "Do not pay again.\n\n" +
      "Booking Reference: " +
      pendingBooking.reference + "\n\n" +
      "Contact: " + BUSINESS_EMAIL,
      "warning"
    );

    return true;
  }

  return false;
}

// ========================================
// AUTOMATIC PAYMENT VERIFICATION
// ========================================

async function pollPayment() {
  if (polling || !pendingBooking) {
    return;
  }

  polling = true;

  submitButton.disabled = true;

  submitButton.textContent =
    "Verifying Payment...";

  try {
    for (let attempt = 0; attempt < 18; attempt++) {
      await new Promise(resolve =>
        setTimeout(resolve, 10000)
      );

      try {
        const completed =
          await checkPayment();

        if (completed) {
          return;
        }

      } catch {
        // Continue checking the same transaction.
        // Never automatically send another STK Push.
      }
    }

    showMessage(
      "Payment confirmation is still pending.\n\n" +
      "Do not make another payment.\n\n" +
      "Use Check Payment Status below.\n\n" +
      "Booking Reference: " +
      pendingBooking.reference + "\n\n" +
      "Support: " + BUSINESS_EMAIL,
      "warning"
    );

  } finally {
    polling = false;

    if (
      pendingBooking &&
      pendingBooking.stage !== "paid"
    ) {
      submitButton.disabled = false;

      submitButton.textContent =
        "Check Payment Status";
    }
  }
}

// ========================================
// MPESA PAYMENT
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
    status.reference !== pendingBooking.reference ||
    status.amount !== pendingBooking.amount ||
    status.currency !== "KES" ||
    status.bookingStatus !== "awaiting_payment" ||
    status.paymentStatus !== "unpaid"
  ) {
    throw new Error(
      "Booking details require verification."
    );
  }

  if (!status.paymentAllowed) {
    showMessage(
      "Online payments are currently unavailable " +
      "or your checkout has expired.\n\n" +
      "No new payment has been requested.",
      "warning"
    );

    submitButton.textContent =
      "Check Checkout Status";

    return;
  }

  pendingBooking.stage = "payment";

  // Save recovery information before requesting payment.

  try {
    saveBooking();
  } catch {
    pendingBooking.stage = "checkout";

    throw new Error(
      "Unable to save payment recovery information. " +
      "No payment has been requested."
    );
  }

  submitButton.disabled = true;

  submitButton.textContent =
    "Sending M-Pesa Prompt...";

  showMessage(
    "Sending your M-Pesa payment request...",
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

      "Amount: " +
      money(pendingBooking.amount) + "\n\n" +

      "Booking Reference: " +
      pendingBooking.reference + "\n\n" +

      "After successful payment, contact us by email " +
      "to confirm your flight availability.",
      "info"
    );

  } catch {
    showMessage(
      "The payment request could not be confirmed.\n\n" +
      "Do not request another payment until the " +
      "current transaction has been checked.\n\n" +
      "Reference: " + pendingBooking.reference,
      "warning"
    );
  }

  await pollPayment();
}

// ========================================
// CREATE SIMPLE BOOKING
// ========================================

async function createBooking() {
  if (!form.reportValidity()) {
    return;
  }

  if (
    !termsCheckbox ||
    !termsNotice ||
    !termsCheckbox.checked
  ) {
    throw new Error(
      "Please accept the booking and refund conditions."
    );
  }

  const quote = calculatePrice();

  if (!quote) {
    throw new Error(
      "Select a valid flight package."
    );
  }

  if (quote.amount > MAX_PAYMENT) {
    throw new Error(
      "This booking exceeds the online payment limit."
    );
  }

  const data = new FormData(form);

  const phone = normalizePhone(
    data.get("phone")
  );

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
    passengerList.some(
      passenger => !passenger.name
    )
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

    passengers: passengerList,

    termsAccepted: true,
    termsVersion: TERMS_VERSION
  };

  submitButton.disabled = true;

  submitButton.textContent =
    "Preparing Payment...";

  showMessage(
    "Preparing your booking and M-Pesa checkout...",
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
    result.bookingStatus !== "awaiting_payment" ||
    result.paymentStatus !== "unpaid" ||
    !Number.isFinite(result.expiresAt)
  ) {
    throw new Error(
      "Booking response could not be verified. " +
      "No payment has been requested."
    );
  }

  pendingBooking = {
    reference: result.reference,
    accessToken: result.accessToken,
    amount: result.amount,
    expiresAt: result.expiresAt,
    stage: "checkout"
  };

  saveBooking();
  lockForm(true);

  if (!result.paymentAllowed) {
    showMessage(
      "Booking request created successfully.\n\n" +
      "Online payments are currently disabled.\n" +
      "No money has been requested.\n\n" +
      "Reference: " + result.reference,
      "warning"
    );

    submitButton.textContent =
      "Check Checkout Status";

    return;
  }

  // Proceed directly to M-Pesa.
  // No aircraft availability check.
  // No operator approval before payment.

  await initiatePayment();
}

// ========================================
// FORM SUBMISSION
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

    } else if (
      pendingBooking.stage === "checkout"
    ) {
      if (
        pendingBooking.expiresAt <= Date.now()
      ) {
        clearBooking();
        lockForm(false);

        if (termsCheckbox) {
          termsCheckbox.checked = false;
        }

        showMessage(
          "Your unpaid checkout has expired. " +
          "Please submit a new booking.",
          "warning"
        );

        return;
      }

      await initiatePayment();

    } else if (
      pendingBooking.stage === "payment"
    ) {
      const completed =
        await checkPayment();

      if (!completed) {
        await pollPayment();
      }

    } else if (
      pendingBooking.stage === "paid"
    ) {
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

    } else if (
      pendingBooking.stage !== "paid"
    ) {
      submitButton.disabled = false;

      submitButton.textContent =
        pendingBooking.stage === "payment"
          ? "Check Payment Status"
          : "Check Checkout Status";
    }
  }
});

// ========================================
// LIVE PRICE UPDATES
// ========================================

duration.addEventListener(
  "change",
  updatePrice
);

bookingType.addEventListener(
  "change",
  updatePrice
);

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
// RECOVER BOOKING SESSION
// ========================================

async function restoreBooking() {
  try {
    const stored =
      sessionStorage.getItem(STORAGE_KEY);

    if (!stored) {
      // Prevent an older unresolved payment
      // from being accidentally repeated.

      for (const oldKey of [
        "ank_instant_booking",
        "ank_pending_booking"
      ]) {
        const oldStored =
          sessionStorage.getItem(oldKey);

        if (!oldStored) {
          continue;
        }

        const oldBooking =
          JSON.parse(oldStored);

        if (
          oldBooking &&
          ["payment", "processing"].includes(
            oldBooking.stage
          )
        ) {
          pendingBooking = {
            ...oldBooking,
            stage: "payment"
          };

          lockForm(true);

          submitButton.textContent =
            "Check Payment Status";

          submitButton.disabled = false;

          showMessage(
            "An earlier payment requires verification. " +
            "Do not make another payment.\n\n" +
            "Reference: " +
            pendingBooking.reference,
            "warning"
          );

          return;
        }
      }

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
      !["checkout", "payment", "paid"].includes(
        saved.stage
      )
    ) {
      return;
    }

    pendingBooking = saved;

    if (
      saved.stage === "checkout" &&
      saved.expiresAt <= Date.now()
    ) {
      clearBooking();
      return;
    }

    lockForm(true);

    totalAmount.textContent =
      money(saved.amount);

    showMessage(
      "Existing booking recovered.\n\n" +
      "Reference: " + saved.reference + "\n\n" +
      "Amount: " + money(saved.amount),
      "info"
    );

    submitButton.textContent =
      saved.stage === "checkout"
        ? "Check Checkout Status"
        : "Check Payment Status";

    submitButton.disabled = false;

    if (saved.stage === "paid") {
      await checkPayment();
    }

  } catch {
    if (pendingBooking) {
      showMessage(
        "Unable to recover the current booking status. " +
        "Do not make another payment.\n\n" +
        "Contact: " + BUSINESS_EMAIL,
        "warning"
      );
    }
  }
}

// ========================================
// INITIALIZE WEBSITE
// ========================================

const year =
  document.getElementById("year");

if (year) {
  year.textContent =
    new Date().getFullYear();
}

seats.min = "1";
seats.max = String(MAX_PASSENGERS);

updatePassengers();
updatePrice();
restoreBooking();
