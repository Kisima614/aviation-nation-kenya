
"use strict";

const crypto = require("crypto");

const TIMESTAMP_TOLERANCE = 5 * 60 * 1000;

// ========================================
// VERIFY ZETUPAY WEBHOOK SIGNATURE
// ========================================

function verifyWebhookSignature(rawBody, header) {
  const secret =
    process.env.ZETUPAY_SECRET_KEY;

  if (
    !secret ||
    !Buffer.isBuffer(rawBody) ||
    typeof header !== "string"
  ) {
    return false;
  }

  const parts = Object.create(null);

  for (const item of header.split(",")) {
    const index = item.indexOf("=");

    if (index < 1) {
      return false;
    }

    const key = item
      .slice(0, index)
      .trim();

    const value = item
      .slice(index + 1)
      .trim();

    if (Object.hasOwn(parts, key)) {
      return false;
    }

    parts[key] = value;
  }

  if (
    !/^\d{10,13}$/.test(parts.t || "") ||
    !/^[a-f0-9]{64}$/i.test(parts.v1 || "")
  ) {
    return false;
  }

  let timestamp = Number(parts.t);

  if (timestamp < 1e12) {
    timestamp *= 1000;
  }

  if (
    !Number.isSafeInteger(timestamp) ||
    Math.abs(Date.now() - timestamp) >
      TIMESTAMP_TOLERANCE
  ) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", secret.trim())
    .update(parts.t + ".")
    .update(rawBody)
    .digest();

  const supplied = Buffer.from(
    parts.v1,
    "hex"
  );

  return (
    expected.length === supplied.length &&
    crypto.timingSafeEqual(
      expected,
      supplied
    )
  );
}

// ========================================
// PARSE AUTHENTICATED WEBHOOK
// ========================================

function parseWebhook(rawBody, signature) {
  if (
    !verifyWebhookSignature(
      rawBody,
      signature
    )
  ) {
    const error = new Error(
      "Invalid webhook signature."
    );

    error.status = 401;
    throw error;
  }

  let payload;

  try {
    payload = JSON.parse(
      rawBody.toString("utf8")
    );

  } catch {
    const error = new Error(
      "Invalid webhook JSON."
    );

    error.status = 400;
    throw error;
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    const error = new Error(
      "Invalid webhook payload."
    );

    error.status = 400;
    throw error;
  }

  // Subscription events are not used
  // by Aviation Nation Kenya.

  if (Object.hasOwn(payload, "event")) {
    return {
      ignored: true,
      reason: "subscription_event"
    };
  }

  // Process successful transactions only.

  if (payload.status !== "success") {
    return {
      ignored: true,
      reason: "non_successful_payment"
    };
  }

  const reference = payload.reference;

  if (
    typeof reference !== "string" ||
    !/^ANK-[a-f0-9-]{36}$/i.test(reference)
  ) {
    return {
      ignored: true,
      reason: "unrelated_transaction"
    };
  }

  const waveTransactionId =
    payload.waveTransactionId;

  const receiptNumber =
    payload.receiptNumber;

  const amount = Number(payload.amount);

  if (
    typeof waveTransactionId !== "string" ||
    !waveTransactionId.trim() ||
    waveTransactionId.length > 255 ||

    typeof receiptNumber !== "string" ||
    !receiptNumber.trim() ||
    receiptNumber.length > 255 ||

    !Number.isInteger(amount) ||
    amount < 1 ||
    amount > 250000
  ) {
    const error = new Error(
      "Incomplete transaction details."
    );

    error.status = 400;
    throw error;
  }

  return {
    ignored: false,

    reference,

    waveTransactionId:
      waveTransactionId.trim(),

    receiptNumber:
      receiptNumber.trim(),

    amount,

    status: "success",

    currency:
      typeof payload.currency === "string"
        ? payload.currency
        : null
  };
}

// ========================================
// GENERATE UNIQUE TRANSACTION ID
// ========================================

function getWebhookId(waveTransactionId) {
  if (
    typeof waveTransactionId !== "string" ||
    !waveTransactionId.trim()
  ) {
    throw new Error(
      "Missing transaction identifier."
    );
  }

  return crypto
    .createHash("sha256")
    .update(waveTransactionId.trim())
    .digest("hex");
}

// ========================================
// EXPORT WEBHOOK FUNCTIONS
// ========================================

module.exports = {
  verifyWebhookSignature,
  parseWebhook,
  getWebhookId
};
