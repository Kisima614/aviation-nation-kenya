
import { NextResponse } from "next/server";
import crypto from "node:crypto";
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

function verifySecret(received, expected) {
  if (!received || !expected) return false;

  const a = Buffer.from(received);
  const b = Buffer.from(expected);

  return (
    a.length === b.length &&
    crypto.timingSafeEqual(a, b)
  );
}

async function verifyPayment(paymentKey, secret) {
  const response = await fetch(
    `${API_URL}/${encodeURIComponent(paymentKey)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: "application/json"
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    }
  );

  const result = await response.json();

  if (
    !response.ok ||
    result.success !== true ||
    !result.data
  ) {
    throw new Error("Payment verification failed");
  }

  return result.data;
}

export async function POST(request) {
  try {
    const secret =
      process.env.ZETUPAY_SECRET_KEY;

    if (!secret) {
      return reply(
        "Payment configuration unavailable",
        503
      );
    }

    const receivedSecret =
      request.headers.get("x-zetupay-secret");

    if (!verifySecret(receivedSecret, secret)) {
      return reply("Unauthorized webhook", 401);
    }

    const payload = await request.json();

    if (payload.event !== "payment.success") {
      return NextResponse.json({
        success: true,
        outcome: "ignored"
      });
    }

    const notification = payload.data;

    const reference = notification?.reference;

    if (
      typeof reference !== "string" ||
      !/^ANK-[a-f0-9-]{36}$/i.test(reference)
    ) {
      return reply("Invalid reference");
    }

    const db = getDb();

    const bookingRef = db
      .collection("bookings")
      .doc(reference);

    const snapshot = await bookingRef.get();

    if (!snapshot.exists) {
      return reply("Booking not found", 404);
    }

    const booking = snapshot.data();

    if (booking.paymentStatus === "paid") {
      return NextResponse.json({
        success: true,
        outcome: "already_paid"
      });
    }

    if (
      !booking.paymentKey ||
      !booking.waveTransactionId
    ) {
      return reply(
        "Payment initiation still processing",
        503
      );
    }

    if (
      notification.waveTransactionId !==
      booking.waveTransactionId
    ) {
      return reply("Transaction mismatch", 409);
    }

    const payment = await verifyPayment(
      booking.paymentKey,
      secret
    );

    if (
      payment.status !== "success" ||
      payment.reference !== reference ||
      payment.waveTransactionId !==
        booking.waveTransactionId ||
      Number(payment.amount) !== booking.amount ||
      payment.currency !== "KES"
    ) {
      return reply(
        "Payment could not be verified",
        409
      );
    }

    const lockRef = db
      .collection("_system")
      .doc("availability_lock");

    const paymentRef = db
      .collection("verified_payments")
      .doc(
        crypto
          .createHash("sha256")
          .update(booking.waveTransactionId)
          .digest("hex")
      );

    const outcome = await db.runTransaction(
      async transaction => {

        await transaction.get(lockRef);

        const currentSnapshot =
          await transaction.get(bookingRef);

        const existingPayment =
          await transaction.get(paymentRef);

        if (!currentSnapshot.exists) {
          return "not_found";
        }

        const current = currentSnapshot.data();

        if (current.paymentStatus === "paid") {
          return "already_paid";
        }

        if (existingPayment.exists) {
          return "duplicate_transaction";
        }

        if (
          current.paymentStatus !== "processing" ||
          current.amount !== Number(payment.amount) ||
          current.currency !== payment.currency ||
          current.paymentKey !== booking.paymentKey ||
          current.waveTransactionId !==
            payment.waveTransactionId
        ) {
          return "mismatch";
        }

        const helicopterIds =
          Array.isArray(current.helicopterIds)
            ? current.helicopterIds
            : [];

        const reservationRefs =
          helicopterIds.map(id =>
            db.collection("reservations")
              .doc(reference + "_" + id)
          );

        const reservations = await Promise.all(
          reservationRefs.map(ref =>
            transaction.get(ref)
          )
        );

        const aircraft = await Promise.all(
          helicopterIds.map(id =>
            transaction.get(
              db.collection("helicopters").doc(id)
            )
          )
        );

        const validReservations =
          helicopterIds.length > 0 &&
          helicopterIds.length ===
            current.helicopters &&
          reservations.every(doc => {
            if (!doc.exists) return false;

            const item = doc.data();

            return (
              item.reference === reference &&
              item.status === "payment_processing" &&
              item.start === current.start &&
              item.end === current.end
            );
          });

        const validAircraft =
          aircraft.every(doc => {
            if (!doc.exists) return false;

            const item = doc.data();

            return (
              item.active === true &&
              item.operatorApproved === true &&
              item.capacity === 4 &&
              Array.isArray(item.operatingWindows) &&
              item.operatingWindows.some(window =>
                window.start <= current.start &&
                window.end >= current.end
              ) &&
              Array.isArray(item.approvedRoutes) &&
              item.approvedRoutes.some(route =>
                route.pickup?.trim().toLowerCase() ===
                  current.pickup.toLowerCase() &&
                route.destination?.trim().toLowerCase() ===
                  current.destination.toLowerCase() &&
                route.dropoff?.trim().toLowerCase() ===
                  current.dropoff.toLowerCase()
              )
            );
          });

        const ready =
          validReservations &&
          validAircraft &&
          current.start > Date.now() &&
          current.bookingStatus ===
            "availability_approved";

        transaction.create(paymentRef, {
          reference,
          waveTransactionId:
            payment.waveTransactionId,
          amount: current.amount,
          currency: "KES",
          verifiedAt:
            FieldValue.serverTimestamp()
        });

        transaction.update(bookingRef, {
          paymentStatus: "paid",

          bookingStatus: ready
            ? "paid_pending_confirmation"
            : "paid_requires_review",

          receiptNumber:
            payment.receiptNumber || null,

          paymentProvider: "ZetuPay",

          paymentVerified: true,

          paidAt:
            FieldValue.serverTimestamp(),

          updatedAt:
            FieldValue.serverTimestamp()
        });

        if (validReservations) {
          for (const ref of reservationRefs) {
            transaction.update(ref, {
              status: "paid",
              updatedAt:
                FieldValue.serverTimestamp()
            });
          }
        }

        transaction.set(
          lockRef,
          {
            updatedAt:
              FieldValue.serverTimestamp()
          },
          { merge: true }
        );

        return ready
          ? "paid"
          : "paid_requires_review";
      }
    );

    if (
      outcome === "mismatch" ||
      outcome === "duplicate_transaction"
    ) {
      return reply(
        "Payment requires investigation",
        409
      );
    }

    if (outcome === "not_found") {
      return reply("Booking not found", 404);
    }

    return NextResponse.json({
      success: true,
      outcome
    });

  } catch (error) {
    console.error("Webhook processing failed");

    return reply(
      "Unable to verify payment",
      500
    );
  }
}

export async function GET() {
  return NextResponse.json({
    service: "Aviation Nation Kenya",
    webhook: "ZetuPay",
    status: "active"
  });
}
