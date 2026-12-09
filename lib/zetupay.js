
"use strict";

const BASE_URL =
  "https://pay.zetupay.co.ke/api/v1";

const MAX_PAYMENT = 250000;

// GET SECRET KEY

function getSecretKey() {
  const key = process.env.ZETUPAY_SECRET_KEY;

  if (!key || !key.trim()) {
    throw new Error(
      "ZetuPay secret key is not configured."
    );
  }

  return key.trim();
}

// NORMALIZE MPESA PHONE NUMBER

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

  if (!/^254[17]\d{8}$/.test(phone)) {
    throw new Error(
      "Invalid M-Pesa phone number."
    );
  }

  return phone;
}

// ZETUPAY API REQUEST

async function zetuPayRequest(
  endpoint,
  options = {}
) {
  const secretKey = getSecretKey();

  const controller = new AbortController();

  const timeout = setTimeout(() => {
    controller.abort();
  }, 20000);

  try {
    const headers = {
      Authorization: `Bearer ${secretKey}`,
      Accept: "application/json",
      "Content-Type": "application/json"
    };

    if (options.idempotencyKey) {
      headers["Idempotency-Key"] =
        options.idempotencyKey;
    }

    const response = await fetch(
      BASE_URL + endpoint,
      {
        method: options.method || "GET",
        headers,

        body: options.body
          ? JSON.stringify(options.body)
          : undefined,

        signal: controller.signal,
        cache: "no-store",
        redirect: "error"
      }
    );

    let result;

    try {
      result = await response.json();

    } catch {
      throw new Error(
        "Invalid response from payment provider."
      );
    }

    if (
      !response.ok ||
      result.success !== true ||
      !result.data
    ) {
      const error = new Error(
        "Payment provider request failed."
      );

      error.providerStatus = response.status;

      throw error;
    }

    return result.data;

  } finally {
    clearTimeout(timeout);
  }
}

// VALIDATE BOOKING REFERENCE

function validateReference(reference) {
  if (
    typeof reference !== "string" ||
    !/^ANK-[a-f0-9-]{36}$/i.test(reference)
  ) {
    throw new Error(
      "Invalid booking reference."
    );
  }

  return reference;
}

// INITIATE MPESA STK PUSH

async function initiateSTKPush({
  amount,
  phoneNumber,
  reference
}) {
  if (
    process.env.BOOKINGS_ENABLED !== "true" ||
    process.env.PAYMENTS_ENABLED !== "true"
  ) {
    throw new Error(
      "Online payments are not enabled."
    );
  }

  amount = Number(amount);

  if (
    !Number.isInteger(amount) ||
    amount < 1 ||
    amount > MAX_PAYMENT
  ) {
    throw new Error(
      "Invalid payment amount."
    );
  }

  reference = validateReference(reference);

  const phone = normalizePhone(phoneNumber);

  const payment = await zetuPayRequest(
    "/payment/stk-push",
    {
      method: "POST",

      idempotencyKey: reference,

      body: {
        amount,
        phoneNumber: phone,
        reference,
        currency: "KES"
      }
    }
  );

  if (
    typeof payment.paymentKey !== "string" ||
    !payment.paymentKey ||
    typeof payment.waveTransactionId !== "string" ||
    !payment.waveTransactionId ||
    payment.reference !== reference ||
    Number(payment.amount) !== amount ||
    payment.currency !== "KES" ||
    normalizePhone(payment.phoneNumber) !== phone
  ) {
    throw new Error(
      "Payment response requires verification."
    );
  }

  return {
    paymentKey: payment.paymentKey,

    waveTransactionId:
      payment.waveTransactionId,

    reference: payment.reference,

    amount: Number(payment.amount),

    currency: payment.currency,

    status: payment.status,

    checkoutRequestId:
      payment.checkoutRequestId || null
  };
}

// GET PAYMENT STATUS

async function getPaymentStatus(paymentKey) {
  if (
    typeof paymentKey !== "string" ||
    !paymentKey.trim() ||
    paymentKey.length > 255
  ) {
    throw new Error(
      "Invalid payment identifier."
    );
  }

  return zetuPayRequest(
    "/payment/stk-push/" +
    encodeURIComponent(paymentKey),
    {
      method: "GET"
    }
  );
}

// VERIFY PAYMENT AGAINST FIREBASE BOOKING

async function verifyPayment({
  paymentKey,
  waveTransactionId,
  reference,
  expectedAmount,
  expectedPhone
}) {
  reference = validateReference(reference);

  expectedAmount = Number(expectedAmount);

  if (
    !Number.isInteger(expectedAmount) ||
    expectedAmount < 1 ||
    expectedAmount > MAX_PAYMENT
  ) {
    throw new Error(
      "Invalid expected payment amount."
    );
  }

  if (
    typeof waveTransactionId !== "string" ||
    !waveTransactionId
  ) {
    throw new Error(
      "Missing transaction identifier."
    );
  }

  const payment = await getPaymentStatus(
    waveTransactionId
  );

  const matchesBooking =
    payment.paymentKey === paymentKey &&
    payment.waveTransactionId ===
      waveTransactionId &&
    payment.reference === reference &&
    Number(payment.amount) === expectedAmount &&
    payment.currency === "KES" &&
    normalizePhone(payment.phoneNumber) ===
      normalizePhone(expectedPhone);

  if (!matchesBooking) {
    throw new Error(
      "Payment details do not match booking."
    );
  }

  const paid =
    payment.status === "success" &&
    typeof payment.receiptNumber === "string" &&
    payment.receiptNumber.trim().length > 0;

  return {
    verified: paid,

    status: payment.status,

    reference: payment.reference,

    amount: Number(payment.amount),

    currency: payment.currency,

    paymentKey: payment.paymentKey,

    waveTransactionId:
      payment.waveTransactionId,

    receiptNumber:
      payment.receiptNumber || null,

    paidAt:
      payment.paidAt || null,

    resultCode:
      payment.resultCode ?? null
  };
}

// EXPORT PAYMENT FUNCTIONS

module.exports = {
  initiateSTKPush,
  getPaymentStatus,
  verifyPayment
};
