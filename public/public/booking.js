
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

let submitting = false;

// Currency formatting

function money(amount) {
  return "KSh " + Number(amount).toLocaleString("en-KE");
}

// Kenya date

function kenyaToday() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = {};

  parts.forEach((part) => {
    values[part.type] = part.value;
  });

  return `${values.year}-${values.month}-${values.day}`;
}

flightDate.min = kenyaToday();

// Calculate booking amount

function calculateTotal() {
  const count = Number(seats.value);
  const minutes = Number(duration.value);
  const type = bookingType.value;

  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_PASSENGERS ||
    !Object.hasOwn(PRICES, minutes)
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

// Update booking summary

function updateTotal() {
  const quote = calculateTotal();

  if (!quote) {
    totalAmount.textContent = "Invalid selection";
    helicopterCount.textContent =
      "Select between 1 and 40 passengers.";

    return;
  }

  totalAmount.textContent = money(quote.amount);

  helicopterCount.textContent =
    quote.helicopters +
    (quote.helicopters === 1
      ? " helicopter estimated"
      : " helicopters estimated");

  if (quote.amount > MAX_PAYMENT) {
    helicopterCount.textContent +=
      " — Contact us for larger payments.";
  }
}

// Generate passenger fields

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
    const container = document.createElement("div");

    container.className = "passenger";

    const heading = document.createElement("h4");

    heading.textContent = "Passenger " + (index + 1);

    const label = document.createElement("label");

    label.textContent = "Full Name";
    label.htmlFor = "passenger-" + index;

    const input = document.createElement("input");

    input.type = "text";
    input.id = "passenger-" + index;
    input.name = "passengerName";
    input.placeholder = "Enter passenger full name";
    input.required = true;
    input.maxLength = 120;
    input.value = previousNames[index] || "";

    container.appendChild(heading);
    container.appendChild(label);
    container.appendChild(input);

    passengers.appendChild(container);
  }
}

// Normalize Kenyan phone numbers

function normalizePhone(value) {
  let phone = String(value)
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

  if (!/^254[17]\d{8}$/.test(phone)) {
    return null;
  }

  return phone;
}

// Display booking status

function showMessage(text, type = "info") {
  message.textContent = text;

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

// Package selection buttons

document.querySelectorAll("[data-duration]")
  .forEach((button) => {
    button.addEventListener("click", () => {
      if (submitting) return;

      bookingType.value = "individual";
      duration.value = button.dataset.duration;

      updateTotal();
    });
  });

// Private helicopter button

document.getElementById("privateButton")
  .addEventListener("click", () => {
    if (submitting) return;

    bookingType.value = "private";
    duration.value = "60";
    seats.value = "3";

    renderPassengers();
    updateTotal();
  });

// Automatic price updates

bookingType.addEventListener("change", updateTotal);

duration.addEventListener("change", updateTotal);

seats.addEventListener("input", () => {
  renderPassengers();
  updateTotal();
});

// Validate flight schedule

function validSchedule() {
  const date = flightDate.value;
  const time = flightTime.value;

  if (!date || !time) {
    return false;
  }

  const start = new Date(
    `${date}T${time}:00+03:00`
  ).getTime();

  return (
    Number.isFinite(start) &&
    start > Date.now()
  );
}

// API request helper

async function apiRequest(url, data) {
  const controller = new AbortController();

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

    const result = await response.json();

    if (!response.ok || result.success !== true) {
      throw new Error(
        result.message ||
        "Unable to complete your request."
      );
    }

    return result;

  } finally {
    clearTimeout(timeout);
  }
}

// Submit booking request

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (submitting) {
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
      "Please select a valid future flight date and time.",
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
      "Please enter valid Kenyan phone numbers.",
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
    manifest.some((passenger) => !passenger.name)
  ) {
    showMessage(
      "Please enter all passenger names.",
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
  submitButton.disabled = true;

  submitButton.textContent =
    "Checking Flight Availability...";

  showMessage(
    "Checking your requested flight details..."
  );

  let reservationCreated = false;

  try {
    const result = await apiRequest(
      "/api/booking/create",
      booking
    );

    reservationCreated = true;

    if (
      !result.reference ||
      result.currency !== "KES" ||
      Number(result.amount) !== quote.amount
    ) {
      showMessage(
        "The booking details require verification. " +
        "Please contact Aviation Nation Kenya. " +
        "No payment has been requested.",
        "error"
      );

      return;
    }

    showMessage(
      "Availability reservation received. " +
      "Reference: " + result.reference +
      ". Amount: " + money(result.amount) +
      ". Online payment is not yet enabled. " +
      "Your flight is not confirmed.",
      "info"
    );

  } catch (error) {
    if (error.name === "AbortError") {
      showMessage(
        "The request timed out. Its status is uncertain. " +
        "Please contact support before trying again.",
        "error"
      );

      reservationCreated = true;

    } else {
      showMessage(
        error.message ||
        "Unable to process your booking.",
        "error"
      );
    }

  } finally {
    submitting = false;

    submitButton.disabled = reservationCreated;

    submitButton.textContent = reservationCreated
      ? "Request Submitted"
      : "Continue to Payment";
  }
});

// Initialize website

document.getElementById("year").textContent =
  new Date().getFullYear();

renderPassengers();
updateTotal();
