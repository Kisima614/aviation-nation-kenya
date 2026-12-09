import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getDb } from "../../../../lib/firebase";

export const runtime = "nodejs";

const PRICES = {
  45: 10500,
  60: 15000,
  120: 25000
};

export async function POST(request) {
  try {
    // Only allow simulated bookings during development.
    if (process.env.BOOKING_TEST_MODE !== "true") {
      return NextResponse.json(
        {
          success: false,
          message: "Online bookings are not yet enabled."
        },
        { status: 503 }
      );
    }

    const body = await request.json();

    const duration = Number(body.duration);
    const seats = Number(body.seats);
    const bookingType = body.bookingType;

    if (
      !Object.hasOwn(PRICES, duration) ||
      !Number.isInteger(seats) ||
      seats < 1 ||
      seats > 40 ||
      !["individual", "private"].includes(bookingType)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid booking details."
        },
        { status: 400 }
      );
    }

    const helicopters = Math.ceil(seats / 4);

    const amount =
      bookingType === "private"
        ? Math.round(
            33000 * PRICES[duration] / 15000
          ) * helicopters
        : PRICES[duration] * seats;

    if (amount > 250000) {
      return NextResponse.json(
        {
          success: false,
          message: "Booking exceeds the payment limit."
        },
        { status: 400 }
      );
    }

    const reference = "ANK-" + randomUUID();

    const booking = {
      reference,
      bookingType,
      duration,
      seats,
      helicopters,
      amount,
      currency: "KES",
      bookingStatus: "pending_availability",
      paymentStatus: "unpaid",
      testMode: true,
      createdAt: FieldValue.serverTimestamp()
    };

    const db = getDb();

    await db
      .collection("test_bookings")
      .doc(reference)
      .create(booking);

    return NextResponse.json({
      success: true,
      reference,
      amount,
      currency: "KES",
      paymentStatus: "unpaid",
      testMode: true
    });

  } catch (error) {
    console.error("Booking creation failed");

    return NextResponse.json(
      {
        success: false,
        message: "Unable to create booking."
      },
      { status: 500 }
    );
  }
}