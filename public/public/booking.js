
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
const STORAGE_KEY = "ank_pending_booking";

const form = document.getElementById("bookingForm");
const bookingType = document.getElementById("bookingType");
const duration = document.getElementById("duration");
const seats = document.getElementById("seats");
const passengers = document.getElementById("passengers");
const totalAmount = document.getElementById("totalAmount");
const helicopterCount = document.getElementById("helicopterCount");
const flightDate = document.getElementById("flightDate");
const submitButton = document.getElementById("submitButton");
const message = document.getElementById("message");

let pending = null;
let busy = false;
let polling = false;

function money(amount) {
  return "KSh " + Number(amount).toLocaleString("en-KE");
}

function showMessage(text, type = "info") {
  message.textContent = text;
  message.style.display = "block";
  message.style.padding = "18px";
  message.style.borderRadius = "10px";
  message.style.marginTop = "15px";

  message.style.background =
    type === "error" ? "#fff1f2" :
    type === "success" ? "#ecfdf3" :
    "#eff6ff";

  message.style.color =
    type === "error" ? "#991b1b" :
    type === "success" ? "#166534" :
    "#1e40af";
}

function kenyaToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

flightDate.min = kenyaToday();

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
    seats: count,
    duration: minutes,
    bookingType: type,
    helicopters,
    amount
  };
}

function updatePrice() {
  const quote = calculateTotal();

  if (!quote) {
    totalAmount.textContent = "KSh 0";
    helicopterCount.textContent = "";
    return;
  }

  totalAmount.textContent = money(quote.amount);

  helicopterCount.textContent =
    quote.helicopters +
    (quote.helicopters === 1
      ? " helicopter estimated"
      : " helicopters estimated");
}

function updatePassengers() {
  const previous = Array.from(
    passengers.querySelectorAll("input")
  ).map(input => input.value);

  const count = Number(seats.value);

  passengers.replaceChildren();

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

    const input = document.createElement("input");

    input.type = "text";
    input.required = true;
    input.maxLength = 120;
    input.placeholder = "Enter passenger full name";
    input.value = previous[i] || "";
    input.id = "passenger_" + i;

    label.htmlFor = input.id;

    wrapper.append(label, input);
    passengers.appendChild(wrapper);
  }
}

bookingType.addEventListener("change", updatePrice);
duration.addEventListener("change", updatePrice);

seats.addEventListener("change", () => {
  updatePrice();
  updatePassengers();
});

const privateButton =
  document.getElementById("privateButton");

if (privateButton) {
  privateButton.addEventListener("click", () => {
    if (pending) return;

    bookingType.value = "private";
    updatePrice();

    form.scrollIntoView({
      behavior: "smooth"
    });
  });
}

const year = document.getElementById("year");

if (year) {
  year.textContent = new Date().getFullYear();
}

// ========================================
// API REQUESTS
// ========================================

async function api(endpoint, data) {
  const controller = new AbortController();

  const timer = setTimeout(
    () => controller.abort(),
    30000
  );

  try {
    const response = await fetch(endpoint, {
      method: "POST",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify(data),
      cache: "no-store",
      signal: controller.signal
    });

    let result;

    try {
      result = await response.json();
    } catch {
      throw new Error(
        "Unable to verify server response."
      );
    }

    if (!response.ok || result.success !== true) {
      const error = new Error(
        result.message || "Request failed."
      );

      error.status = response.status;
      error.paymentStatus = result.paymentStatus;

      throw error;
    }

    return result;

  } finally {
    clearTimeout(timer);
  }
}

// ========================================
// BOOKING SESSION
// ========================================

function savePending() {
  sessionStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(pending)
  );
}

function lockForm() {
  form.querySelectorAll(
    "input, select, textarea"
  ).forEach(element => {
    element.disabled = true;
  });
}

function setButton(text, disabled = false) {
  submitButton.textContent = text;
  submitButton.disabled = disabled;
}

function credentials() {
  return {
    reference: pending.reference,
    accessToken: pending.accessToken
  };
}

function displayReference() {
  return " Booking reference: " + pending.reference;
}

// ========================================
// CHECK OPERATOR APPROVAL
// ========================================

async function checkBooking() {
  if (!pending || busy) return;

  busy = true;

  setButton("Checking booking...", true);

  try {
    const result = await api(
      "/api/booking/status",
      credentials()
    );

    if (result.paymentStatus === "paid") {
      displayPaid(result);
      return;
    }

    if (result.paymentStatus === "processing") {
      pending.stage = "payment";
      savePending();

      setButton("Check Payment Status");
      showMessage(
        "Payment verification pending. Do not pay again." +
        displayReference()
      );

      return;
    }

    if (
      result.bookingStatus === "rejected" ||
      result.bookingStatus === "cancelled"
    ) {
      setButton("Booking Unavailable", true);

      showMessage(
        "This booking cannot proceed. Please contact support." +
        displayReference(),
        "error"
      );

      return;
    }

    if (
      result.paymentAllowed === true &&
      result.paymentStatus === "unpaid" &&
      result.amount === pending.amount &&
      result.currency === "KES"
    ) {
      pending.stage = "approved";
      savePending();

      setButton("Pay " + money(result.amount));

      showMessage(
        "Your flight has been approved. You may now continue to M-Pesa payment." +
        displayReference(),
        "success"
      );

      return;
    }

    pending.stage = "approval";
    savePending();

    setButton("Check Booking Status");

    showMessage(
      "Your flight request is awaiting operator approval. No payment is required yet." +
      displayReference()
    );

  } catch (error) {
    setButton("Check Booking Status");

    showMessage(
      error.message,
      "error"
    );

  } finally {
    busy = false;
  }
}

// ========================================
// VERIFIED PAYMENT
// ========================================

function displayPaid(result) {
  pending.stage = "paid";
  savePending();

  setButton("Payment Received", true);

  if (
    result.bookingStatus === "paid_requires_review"
  ) {
    showMessage(
      "Payment received and verified. Your booking requires operator review. Please do not pay again." +
      displayReference(),
      "info"
    );

    return;
  }

  showMessage(
    "M-Pesa payment successfully verified. Awaiting final flight confirmation." +
    displayReference(),
    "success"
  );
}

// ========================================
// PAYMENT STATUS
// ========================================

async function checkPayment() {
  if (!pending || busy) return false;

  busy = true;

  setButton("Verifying Payment...", true);

  try {
    const result = await api(
      "/api/payment/status",
      credentials()
    );

    if (result.paymentStatus === "paid") {
      displayPaid(result);
      return true;
    }

    if (
      result.paymentStatus === "requires_review"
    ) {
      pending.stage = "payment";
      savePending();

      setButton("Check Payment Status");

      showMessage(
        "Payment requires verification. Do not make another payment. Contact support." +
        displayReference(),
        "error"
      );

      return true;
    }

    setButton("Check Payment Status");

    showMessage(
      "Payment has not yet been verified. Please do not pay again until the transaction is resolved." +
      displayReference()
    );

    return false;

  } catch (error) {
    setButton("Check Payment Status");

    showMessage(
      "Unable to verify payment at this time. Do not pay again." +
      displayReference(),
      "error"
    );

    return false;

  } finally {
    busy = false;
  }
}

async function pollPayment() {
  if (polling) return;

  polling = true;

  try {
    for (let i = 0; i < 18; i++) {
      await new Promise(resolve =>
        setTimeout(resolve, 10000)
      );

      const finished = await checkPayment();

      if (finished) break;
    }

  } finally {
    polling = false;
  }
}

// ========================================
// INITIATE MPESA
// ========================================

async function initiatePayment() {
  if (!pending || busy) return;

  busy = true;

  setButton("Requesting M-Pesa...", true);

  try {
    const status = await api(
      "/api/booking/status",
      credentials()
    );

    if (
      status.paymentAllowed !== true ||
      status.paymentStatus !== "unpaid" ||
      status.amount !== pending.amount ||
      status.currency !== "KES"
    ) {
      pending.stage = "approval";
      savePending();

      setButton("Check Booking Status");

      showMessage(
        "Payment is not currently authorized. Please check your booking status."
      );

      return;
    }

    pending.stage = "payment";
    savePending();

    await api(
      "/api/payment/initiate",
      credentials()
    );

    setButton("Check Payment Status");

    showMessage(
      "Check your phone for the M-Pesa prompt. Confirm the amount before entering your PIN."
    );

    pollPayment();

  } catch (error) {
    pending.stage = "payment";
    savePending();

    setButton("Check Payment Status");

    showMessage(
      "Payment request could not be confirmed. Do not submit another payment until its status is verified." +
      displayReference(),
      "error"
    );

  } finally {
    busy = false;
  }
}

// ========================================
// CREATE BOOKING REQUEST
// ========================================

async function createBooking() {
  if (busy) return;

  const quote = calculateTotal();

  if (!quote) {
    showMessage(
      "Select a valid flight package.",
      "error"
    );

    return;
  }

  if (quote.amount > MAX_PAYMENT) {
    showMessage(
      "Booking exceeds the online payment limit of KSh 250,000.",
      "error"
    );

    return;
  }

  const fields = new FormData(form);

  const phone = normalizePhone(
    fields.get("phone")
  );

  const mpesaPhone = normalizePhone(
    fields.get("mpesaPhone")
  );

  if (!phone || !mpesaPhone) {
    showMessage(
      "Enter valid Kenyan phone numbers.",
      "error"
    );

    return;
  }

  const passengerList = Array.from(
    passengers.querySelectorAll("input")
  ).map(input => ({
    name: input.value.trim()
  }));

  if (
    passengerList.length !== quote.seats ||
    passengerList.some(item => !item.name)
  ) {
    showMessage(
      "Enter all passenger names.",
      "error"
    );

    return;
  }

  const data = {
    ...quote,

    fullName: String(
      fields.get("fullName") || ""
    ).trim(),

    email: String(
      fields.get("email") || ""
    ).trim(),

    phone,
    mpesaPhone,

    pickup: String(
      fields.get("pickup") || ""
    ).trim(),

    destination: String(
      fields.get("destination") || ""
    ).trim(),

    dropoff: String(
      fields.get("dropoff") || ""
    ).trim(),

    flightDate: flightDate.value,

    flightTime:
      document.getElementById("flightTime").value,

    instructions: String(
      fields.get("instructions") || ""
    ).trim(),

    passengers: passengerList
  };

  busy = true;

  setButton("Submitting Request...", true);

  try {
    const result = await api(
      "/api/booking/create",
      data
    );

    if (
      !/^ANK-[a-f0-9-]{36}$/i.test(result.reference) ||
      !/^[a-f0-9]{64}$/.test(result.accessToken) ||
      result.amount !== quote.amount ||
      result.currency !== "KES" ||
      result.bookingStatus !==
        "pending_operator_approval"
    ) {
      throw new Error(
        "Booking response requires verification."
      );
    }

    pending = {
      reference: result.reference,
      accessToken: result.accessToken,
      amount: result.amount,
      stage: "approval"
    };

    savePending();
    lockForm();

    setButton("Check Booking Status");

    showMessage(
      "Your booking request has been received successfully. We will review your flight details before payment." +
      displayReference(),
      "success"
    );

  } catch (error) {
    if (!error.status || error.status >= 500) {
      lockForm();

      setButton("Verification Required", true);

      showMessage(
        "The booking request could not be verified. Contact support before submitting again.",
        "error"
      );

    } else {
      setButton("Submit Booking Request");

      showMessage(
        error.message,
        "error"
      );
    }

  } finally {
    busy = false;
  }
}

// ========================================
// FORM SUBMISSION
// ========================================

form.addEventListener("submit", async event => {
  event.preventDefault();

  if (busy) return;

  if (!pending) {
    await createBooking();
    return;
  }

  if (pending.stage === "approval") {
    await checkBooking();
    return;
  }

  if (pending.stage === "approved") {
    await initiatePayment();
    return;
  }

  if (pending.stage === "payment") {
    await checkPayment();
  }
});

// ========================================
// INITIALIZE WEBSITE
// ========================================

updatePassengers();
updatePrice();

setButton("Submit Booking Request");

try {
  const stored = sessionStorage.getItem(
    STORAGE_KEY
  );

  if (stored) {
    const saved = JSON.parse(stored);

    if (
      /^ANK-[a-f0-9-]{36}$/i.test(saved.reference) &&
      /^[a-f0-9]{64}$/.test(saved.accessToken) &&
      Number.isInteger(saved.amount)
    ) {
      pending = saved;

      lockForm();

      if (pending.stage === "paid") {
        setButton("Check Payment Status");
        pending.stage = "payment";
        checkPayment();

      } else if (pending.stage === "payment") {
        setButton("Check Payment Status");
        checkPayment();

      } else {
        setButton("Check Booking Status");
        checkBooking();
      }
    }
  }

} catch {
  showMessage(
    "Unable to restore your booking session. Contact support if you previously submitted a request.",
    "error"
  );
}
