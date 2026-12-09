
export const SEATS_PER_HELICOPTER = 4;

export const PRICES = {
  45: 10500,
  60: 15000,
  120: 25000
};

export function calculatePrice(
  duration,
  seats,
  bookingType
) {
  if (
    !Object.hasOwn(PRICES, duration) ||
    !Number.isInteger(seats) ||
    seats < 1 ||
    seats > 40 ||
    !["individual", "private"].includes(bookingType)
  ) {
    throw new Error("Invalid booking details.");
  }

  const helicopters = Math.ceil(
    seats / SEATS_PER_HELICOPTER
  );

  const amount =
    bookingType === "private"
      ? Math.round(
          33000 * PRICES[duration] / 15000
        ) * helicopters
      : PRICES[duration] * seats;

  return {
    amount,
    helicopters,
    currency: "KES"
  };
}

export function getFlightWindow(
  flightDate,
  flightTime,
  duration
) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(flightDate) ||
    !/^\d{2}:\d{2}$/.test(flightTime) ||
    !Object.hasOwn(PRICES, duration)
  ) {
    throw new Error("Invalid flight schedule.");
  }

  const start = new Date(
    `${flightDate}T${flightTime}:00+03:00`
  ).getTime();

  if (
    !Number.isFinite(start) ||
    start <= Date.now()
  ) {
    throw new Error(
      "Select a valid future flight date and time."
    );
  }

  const end = start + duration * 60000;

  return { start, end };
}

export function checkAvailability({
  aircraft,
  reservations,
  start,
  end,
  seats,
  bookingType
}) {
  const now = Date.now();

  const required = Math.ceil(
    seats / SEATS_PER_HELICOPTER
  );

  const available = aircraft.filter((helicopter) => {
    if (
      helicopter.active !== true ||
      helicopter.operatorApproved !== true ||
      helicopter.capacity !== 4
    ) {
      return false;
    }

    const withinSchedule =
      Array.isArray(helicopter.operatingWindows) &&
      helicopter.operatingWindows.some(
        (window) =>
          window.start <= start &&
          window.end >= end
      );

    if (!withinSchedule) {
      return false;
    }

    const overlapping = reservations.some(
      (reservation) => {
        if (
          reservation.helicopterId !== helicopter.id
        ) {
          return false;
        }

        const active =
          reservation.status === "confirmed" ||
          reservation.status === "payment_processing" ||
          reservation.status === "paid" ||
          (
            reservation.status === "reserved" &&
            reservation.expiresAt > now
          );

        return (
          active &&
          reservation.start < end &&
          reservation.end > start
        );
      }
    );

    return !overlapping;
  });

  if (available.length < required) {
    return {
      available: false,
      message:
        "Insufficient helicopter availability for the selected schedule."
    };
  }

  return {
    available: true,
    helicopterIds: available
      .slice(0, required)
      .map((helicopter) => helicopter.id),
    helicopters: required,
    seats,
    bookingType
  };
}

// Deployment configuration update
