
import { NextResponse } from "next/server";
import { getDb } from "../../../../lib/firebase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(data, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, private"
    }
  });
}

export async function POST(request) {
  try {
    const body = await request.json();

    const reference = body.reference;

    if (
      typeof reference !== "string" ||
      !/^ANK-[a-f0-9-]{36}$/i.test(reference)
    ) {
      return reply(
        {
          success: false,
          message: "Invalid booking reference."
        },
        400
      );
    }

    const db = getDb();

    const snapshot = await db
      .collection("bookings")
      .doc(reference)
      .get();

    if (!snapshot.exists) {
      return reply(
        {
          success: false,
          message: "Booking not found."
        },
        404
      );
    }

    const booking = snapshot.data();

    let paymentStatus = booking.paymentStatus;
    const bookingStatus = booking.bookingStatus;

    let message = "Checking payment status.";

    if (paymentStatus === "paid") {

      if (bookingStatus === "confirmed") {
        message =
          "Payment verified. Your flight booking " +
          "has been confirmed.";

      } else if (
        bookingStatus === "paid_requires_review"
      ) {
        message =
          "Payment received. Your booking requires " +
          "additional review.";

      } else {
        message =
          "Payment received and verified. " +
          "Awaiting final flight confirmation.";
      }

    } else if (
      paymentStatus === "processing"
    ) {

      if (
        booking.paymentInitiationStatus ===
        "requires_review"
      ) {
        message =
          "Your payment requires verification. " +
          "Please do not pay again.";

      } else {
        message =
          "Awaiting M-Pesa payment confirmation. " +
          "Check your phone.";
      }

    } else if (
      paymentStatus === "failed"
    ) {
      message =
        "Payment was unsuccessful. " +
        "Please contact support before retrying.";

    } else if (
      paymentStatus === "refunded"
    ) {
      message = "Your payment has been refunded.";

    } else if (
      paymentStatus === "unpaid" &&
      booking.expiresAt <= Date.now()
    ) {
      paymentStatus = "expired";

      message =
        "Your reservation has expired. " +
        "Please create a new booking.";

    } else if (
      paymentStatus === "unpaid"
    ) {
      message =
        "Your reservation is awaiting payment.";
    }

    return reply({
      success: true,
      reference,
      amount: booking.amount,
      currency: booking.currency,
      paymentStatus,
      bookingStatus,
      paymentVerified:
        booking.paymentVerified === true,
      confirmed:
        paymentStatus === "paid" &&
        booking.paymentVerified === true &&
        bookingStatus === "confirmed",
      message
    });

  } catch (error) {
    console.error("Payment status check failed");

    return reply(
      {
        success: false,
        message: "Unable to check payment status."
      },
      500
    );
  }
}
