import { NextResponse } from "next/server";

export const runtime = "nodejs";

const API_URL =
  "https://pay.zetupay.co.ke/api/v1/payment/stk-push";

const PRICES = {
  45: 10500,
  60: 15000,
  120: 25000
};

async function initiatePayment(booking) {
  const secretKey = process.env.ZETUPAY_SECRET_KEY;

  if (!secretKey) {
    throw new Error("Payment configuration missing");
  }

  const price = PRICES[booking.duration];

  if (
    !price ||
    !Number.isInteger(booking.seats) ||
    booking.seats < 1 ||
    !["individual", "private"].includes(
      booking.bookingType
    )
  ) {
    throw new Error("Invalid booking details");
  }

  const amount =
    booking.bookingType === "private"
      ? Math.round(33000 * price / 15000) *
        Math.ceil(booking.seats / 4)
      : price * booking.seats;

  if (amount < 1 || amount > 250000) {
    throw new Error("Invalid payment amount");
  }

  const phone = String(booking.phoneNumber)
    .replace(/\s/g, "")
    .replace(/^\+254/, "254")
    .replace(/^0/, "254");

  if (!/^254[17]\d{8}$/.test(phone)) {
    throw new Error("Invalid M-Pesa phone number");
  }

  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": booking.reference
    },
    body: JSON.stringify({
      amount,
      phoneNumber: phone,
      reference: booking.reference,
      currency: "KES"
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(20000)
  });

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error("Payment initiation failed");
  }

  return result.data;
}

export async function POST() {
  // Enable only after secure booking storage,
  // availability checks and verification are ready.

  return NextResponse.json(
    {
      success: false,
      message: "Payment integration is being configured."
    },
    { status: 503 }
  );
}
