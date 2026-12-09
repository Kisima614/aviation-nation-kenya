
import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getDb } from "../../../../lib/firebase";

export const runtime = "nodejs";
export const maxDuration = 30;

const API_URL =
  "https://pay.zetupay.co.ke/api/v1/payment/stk-push";

function reply(message, status = 400) {
  return NextResponse.json(
    { success: false, message },
    { status }
  );
}

export async function POST(request) {
  try {
    if (
      process.env.BOOKINGS_ENABLED !== "true" ||
      process.env.PAYMENTS_ENABLED !== "true"
    ) {
      return reply(
        "Online payments are not yet enabled.",
        503
      );
    }

    const secretKey =
      process.env.ZETUPAY_SECRET_KEY;

    if (!secretKey) {
      return reply(
        "Payment configuration unavailable.",
        503
      );
    }

    const body = await request.json();
    const reference = body.reference;

    if (
      typeof reference !== "string" ||
      !/^ANK-[a-f0-9-]{36}$/i.test(reference)
    ) {
      return reply("Invalid booking reference.");
    }

    const db = getDb();

    const bookingRef = db
      .collection("bookings")
      .doc(reference);

    const lockRef = db
      .collection("_system")
      .doc("availability_lock");

    const result = await db.runTransaction(
      async transaction => {

        await transaction.get(lockRef);

        const snapshot =
          await transaction.get(bookingRef);

        if (!snapshot.exists) {
          return {
            error: "Booking not found."
          };
        }

        const booking = snapshot.data();

        if (booking.paymentStatus === "paid") {
          return {
            error: "Booking is already paid."
          };
        }

        if (booking.paymentStatus !== "unpaid") {
          return {
            error:
              "Payment has already been requested. " +
              "Please wait for verification."
          };
        }

        if (
          booking.bookingStatus !==
            "availability_approved" ||
          booking.expiresAt <= Date.now() ||
          booking.start <= Date.now()
        ) {
          return {
            error:
              "Reservation expired or unavailable."
          };
        }

        if (
          !Number.isInteger(booking.amount) ||
          booking.amount < 1 ||
          booking.amount > 250000 ||
          booking.currency !== "KES" ||
          !/^254[17]\d{8}$/.test(
            booking.mpesaPhone
          )
        ) {
          return {
            error: "Invalid payment details."
          };
        }

        if (
          !Array.isArray(booking.helicopterIds) ||
          booking.helicopterIds.length === 0 ||
          booking.helicopterIds.length !==
            booking.helicopters
        ) {
          return {
            error: "Invalid aircraft reservation."
          };
        }

        const reservationRefs =
          booking.helicopterIds.map(id =>
            db.collection("reservations")
              .doc(reference + "_" + id)
          );

        const reservations = await Promise.all(
          reservationRefs.map(ref =>
            transaction.get(ref)
          )
        );

        const aircraft = await Promise.all(
          booking.helicopterIds.map(id =>
            transaction.get(
              db.collection("helicopters").doc(id)
            )
          )
        );

        const validAircraft = aircraft.every(doc => {
          if (!doc.exists) return false;

          const item = doc.data();

          return (
            item.active === true &&
            item.operatorApproved === true &&
            item.capacity === 4 &&
            Array.isArray(item.operatingWindows) &&
            item.operatingWindows.some(window =>
              window.start <= booking.start &&
              window.end >= booking.end
            ) &&
            Array.isArray(item.approvedRoutes) &&
            item.approvedRoutes.some(route =>
              route.pickup?.trim().toLowerCase() ===
                booking.pickup.toLowerCase() &&
              route.destination?.trim().toLowerCase() ===
                booking.destination.toLowerCase() &&
              route.dropoff?.trim().toLowerCase() ===
                booking.dropoff.toLowerCase()
            )
          );
        });

        if (!validAircraft) {
          return {
            error: "Aircraft no longer available."
          };
        }

        const validReservations =
          reservations.every(doc => {
            if (!doc.exists) return false;

            const data = doc.data();

            return (
              data.reference === reference &&
              data.status === "reserved" &&
              data.expiresAt > Date.now() &&
              data.start === booking.start &&
              data.end === booking.end
            );
          });

        if (!validReservations) {
          return {
            error:
              "Helicopter reservation is no longer valid."
          };
        }

        transaction.update(bookingRef, {
          paymentStatus: "processing",
          paymentRequestedAt:
            FieldValue.serverTimestamp(),
          updatedAt:
            FieldValue.serverTimestamp()
        });

        for (const ref of reservationRefs) {
          transaction.update(ref, {
            status: "payment_processing",
            updatedAt:
              FieldValue.serverTimestamp()
          });
        }

        transaction.set(
          lockRef,
          {
            updatedAt:
              FieldValue.serverTimestamp()
          },
          { merge: true }
        );

        return { booking };
      }
    );

    if (result.error) {
      return reply(result.error, 409);
    }

    const booking = result.booking;

    try {
      const response = await fetch(API_URL, {
        method: "POST",

        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": reference
        },

        body: JSON.stringify({
          amount: booking.amount,
          phoneNumber: booking.mpesaPhone,
          reference,
          currency: "KES"
        }),

        cache: "no-store",

        signal: AbortSignal.timeout(20000)
      });

      const payment = await response.json();

      if (
        !response.ok ||
        payment.success !== true ||
        !payment.data?.paymentKey ||
        !payment.data?.waveTransactionId
      ) {
        throw new Error(
          "Payment initiation requires review."
        );
      }

      await bookingRef.update({
        paymentKey: payment.data.paymentKey,
        waveTransactionId:
          payment.data.waveTransactionId,
        paymentProvider: "ZetuPay",
        paymentInitiationStatus: "submitted",
        updatedAt:
          FieldValue.serverTimestamp()
      });

      return NextResponse.json({
        success: true,
        reference,
        amount: booking.amount,
        currency: "KES",
        paymentStatus: "processing",
        message:
          "Payment request submitted. Check your " +
          "phone for the M-Pesa prompt."
      });

    } catch (paymentError) {

      await bookingRef.update({
        paymentInitiationStatus:
          "requires_review",
        updatedAt:
          FieldValue.serverTimestamp()
      });

      return reply(
        "Payment request could not be confirmed. " +
        "Do not pay again until its status is checked.",
        502
      );
    }

  } catch (error) {
    console.error("Payment initiation failed");

    return reply(
      "Unable to process payment.",
      500
    );
  }
}
