import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getDb } from "../../../../lib/firebase";

export const runtime = "nodejs";

function verifySignature(rawBody, signature) {
  const secret = process.env.ZETUPAY_SECRET_KEY;

  if (!secret || !signature) {
    return false;
  }

  const parts = Object.fromEntries(
    signature.split(",").map(part =>
      part.trim().split("=")
    )
  );

  const timestamp = parts.t;
  const received = parts.v1;

  if (
    !timestamp ||
    !received ||
    !/^\d+$/.test(timestamp) ||
    !/^[a-fA-F0-9]{64}$/.test(received)
  ) {
    return false;
  }

  const now = Math.floor(Date.now() / 1000);

  if (Math.abs(now - Number(timestamp)) > 300) {
    return false;
  }

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");

  return crypto.timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(received, "hex")
  );
}

export async function POST(request) {
  try {
    const rawBody = await request.text();

    const signature = request.headers.get(
      "x-zetupay-signature"
    );

    if (!verifySignature(rawBody, signature)) {
      return NextResponse.json(
        { success: false, message: "Invalid signature" },
        { status: 401 }
      );
    }

    const payload = JSON.parse(rawBody);
    const payment = payload.data || payload;

    const reference = payment.reference;

    if (
      typeof reference !== "string" ||
      !/^ANK-[a-f0-9-]{36}$/i.test(reference)
    ) {
      return NextResponse.json(
        { success: false, message: "Invalid reference" },
        { status: 400 }
      );
    }

    const db = getDb();

    const bookingRef = db
      .collection("bookings")
      .doc(reference);

    const outcome = await db.runTransaction(
      async transaction => {
        const snapshot = await transaction.get(bookingRef);

        if (!snapshot.exists) {
          return "not_found";
        }

        const booking = snapshot.data();

        if (booking.paymentStatus === "paid") {
          return "already_paid";
        }

        if (payment.status !== "success") {
          return "ignored";
        }

        if (
          booking.paymentStatus !== "processing" ||
          booking.bookingStatus !== "availability_approved" ||
          Number(payment.amount) !== booking.amount ||
          payment.currency !== "KES" ||
          !booking.waveTransactionId ||
          payment.waveTransactionId !== booking.waveTransactionId
        ) {
          return "mismatch";
        }

        transaction.update(bookingRef, {
          paymentStatus: "paid",
          bookingStatus: "paid_pending_confirmation",
          receiptNumber: payment.receiptNumber || null,
          paidAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });

        return "paid";
      }
    );

    if (outcome === "not_found") {
      return NextResponse.json(
        { success: false, message: "Booking not found" },
        { status: 404 }
      );
    }

    if (outcome === "mismatch") {
      return NextResponse.json(
        { success: false, message: "Payment mismatch" },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      outcome
    });

  } catch (error) {
    console.error("Webhook processing failed");

    return NextResponse.json(
      { success: false, message: "Webhook processing failed" },
      { status: 500 }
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