
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getDb } from "../../../../lib/firebase";
import {
  calculatePrice,
  getFlightWindow,
  checkAvailability
} from "../../../../lib/availability";

export const runtime = "nodejs";

function clean(value, max = 200) {
  return typeof value === "string"
    ? value.trim().slice(0, max)
    : "";
}

function normalizePhone(value) {
  return String(value || "")
    .replace(/\s/g, "")
    .replace(/^\+254/, "254")
    .replace(/^0/, "254");
}

export async function POST(request) {
  try {
    if (
      process.env.BOOKINGS_ENABLED !== "true"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Online bookings are not yet open."
        },
        { status: 503 }
      );
    }

    const body = await request.json();

    const duration = Number(body.duration);
    const seats = Number(body.seats);
    const bookingType = body.bookingType;

    const fullName = clean(body.fullName);
    const email = clean(body.email);
    const phone = normalizePhone(body.phone);
    const mpesaPhone = normalizePhone(body.mpesaPhone);

    const pickup = clean(body.pickup);
    const destination = clean(body.destination);
    const dropoff = clean(body.dropoff);

    const flightDate = clean(body.flightDate);
    const flightTime = clean(body.flightTime);

    if (
      !fullName ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^254[17]\d{8}$/.test(phone) ||
      !/^254[17]\d{8}$/.test(mpesaPhone) ||
      !pickup ||
      !destination ||
      !dropoff
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Complete all required booking details."
        },
        { status: 400 }
      );
    }

    let pricing;
    let window;

    try {
      pricing = calculatePrice(
        duration,
        seats,
        bookingType
      );

      window = getFlightWindow(
        flightDate,
        flightTime,
        duration
      );
    } catch (error) {
      return NextResponse.json(
        {
          success: false,
          message: error.message
        },
        { status: 400 }
      );
    }

    if (pricing.amount > 250000) {
      return NextResponse.json(
        {
          success: false,
          message: "Booking exceeds the payment limit."
        },
        { status: 400 }
      );
    }

    const passengers = Array.isArray(body.passengers)
      ? body.passengers.map(passenger => ({
          name: clean(passenger?.name)
        }))
      : [];

    if (
      passengers.length !== seats ||
      passengers.some(passenger => !passenger.name)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Complete all passenger details."
        },
        { status: 400 }
      );
    }

    const db = getDb();

    const reference = "ANK-" + randomUUID();

    const bookingRef = db
      .collection("bookings")
      .doc(reference);

    const lockRef = db
      .collection("_system")
      .doc("availability_lock");

    const result = await db.runTransaction(
      async transaction => {

        await transaction.get(lockRef);

        const aircraftSnapshot =
          await transaction.get(
            db.collection("helicopters")
              .where("active", "==", true)
          );

        const reservationsSnapshot =
          await transaction.get(
            db.collection("reservations")
              .where("end", ">", window.start)
          );

        const aircraft = aircraftSnapshot.docs.map(
          doc => ({
            ...doc.data(),
            id: doc.id
          })
        );

        const reservations =
          reservationsSnapshot.docs.map(
            doc => doc.data()
          );

        const eligibleAircraft = aircraft.filter(
          helicopter =>
            Array.isArray(helicopter.approvedRoutes) &&
            helicopter.approvedRoutes.some(route =>
              route.pickup?.trim().toLowerCase() ===
                pickup.toLowerCase() &&
              route.destination?.trim().toLowerCase() ===
                destination.toLowerCase() &&
              route.dropoff?.trim().toLowerCase() ===
                dropoff.toLowerCase()
            )
        );

        const availability = checkAvailability({
          aircraft: eligibleAircraft,
          reservations,
          start: window.start,
          end: window.end,
          seats,
          bookingType
        });

        if (!availability.available) {
          return {
            success: false,
            message:
              "No approved helicopter is available " +
              "for the selected route and schedule."
          };
        }

        const expiresAt =
          Date.now() + 15 * 60 * 1000;

        transaction.create(bookingRef, {
          reference,
          fullName,
          email,
          phone,
          mpesaPhone,
          passengers,
          pickup,
          destination,
          dropoff,
          flightDate,
          flightTime,
          duration,
          seats,
          bookingType,
          helicopters: availability.helicopters,
          helicopterIds: availability.helicopterIds,
          amount: pricing.amount,
          currency: "KES",
          instructions: clean(body.instructions, 1000),
          start: window.start,
          end: window.end,
          expiresAt,
          bookingStatus: "availability_approved",
          paymentStatus: "unpaid",
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });

        for (
          const helicopterId of availability.helicopterIds
        ) {
          const reservationRef = db
            .collection("reservations")
            .doc(reference + "_" + helicopterId);

          transaction.create(reservationRef, {
            reference,
            helicopterId,
            start: window.start,
            end: window.end,
            status: "reserved",
            expiresAt,
            createdAt: FieldValue.serverTimestamp()
          });
        }

        transaction.set(
          lockRef,
          {
            updatedAt: FieldValue.serverTimestamp()
          },
          { merge: true }
        );

        return {
          success: true,
          reference,
          amount: pricing.amount,
          currency: "KES",
          expiresAt,
          bookingStatus: "availability_approved",
          paymentStatus: "unpaid"
        };
      }
    );

    return NextResponse.json(
      result,
      { status: result.success ? 201 : 409 }
    );

  } catch (error) {
    console.error("Booking creation failed", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to create booking."
      },
      { status: 500 }
    );
  }
}
