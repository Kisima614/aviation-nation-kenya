"use client";

import { useState } from "react";

const PACKAGES = [
  { minutes: 45, price: 10500, label: "45 Minutes" },
  { minutes: 60, price: 15000, label: "1 Hour" },
  { minutes: 120, price: 25000, label: "2 Hours" }
];

const money = (amount) =>
  "KSh " + amount.toLocaleString("en-KE");

export default function Home() {
  const [duration, setDuration] = useState(60);
  const [bookingType, setBookingType] = useState("individual");
  const [seats, setSeats] = useState(1);
  const [passengers, setPassengers] = useState([]);
  const [message, setMessage] = useState("");

  const selected = PACKAGES.find(
    (item) => item.minutes === duration
  );

  const privatePrice = Math.round(
    33000 * (selected.price / 15000)
  );

  const helicopters =
    bookingType === "private"
      ? Math.ceil(seats / 4)
      : 0;

  const total =
    bookingType === "private"
      ? privatePrice * helicopters
      : selected.price * seats;

  function updatePassenger(index, field, value) {
    setPassengers((previous) => {
      const updated = [...previous];

      updated[index] = {
        ...updated[index],
        [field]: value
      };

      return updated;
    });
  }

  function handleBooking(event) {
    event.preventDefault();

    setMessage(
      "Online payments are not yet enabled. " +
      "No payment has been collected and no booking " +
      "has been confirmed."
    );
  }

  return (
    <main>
      <header className="header">
        <a href="#" className="brand">
          <span className="brand-icon">✈</span>
          <div>
            AVIATION NATION
            <small>KENYA</small>
          </div>
        </a>

        <nav>
          <a href="#home">Home</a>
          <a href="#packages">Flights</a>
          <a href="#about">About</a>
          <a href="#booking" className="nav-button">
            Book Flight
          </a>
        </nav>
      </header>

      <section className="hero" id="home">
        <div className="hero-content">
          <span className="eyebrow">
            DISCOVER KENYA FROM ABOVE
          </span>

          <h1>
            Your Journey.
            <br />
            Your Destination.
          </h1>

          <p>
            Experience Kenya from a different perspective
            with scenic helicopter flights, private charters
            and flexible destinations.
          </p>

          <div className="hero-actions">
            <a href="#booking" className="primary-button">
              Book Your Flight
            </a>

            <a href="#packages" className="secondary-button">
              Explore Packages
            </a>
          </div>

          <div className="hero-price">
            Flights from <strong>KSh 10,500</strong> per seat
          </div>
        </div>
      </section>

      <section className="features">
        <div>
          <strong>4 Seats</strong>
          <span>Per helicopter</span>
        </div>

        <div>
          <strong>Flexible Routes</strong>
          <span>Multiple departure locations</span>
        </div>

        <div>
          <strong>Private Flights</strong>
          <span>Family and group bookings</span>
        </div>

        <div>
          <strong>M-Pesa</strong>
          <span>Planned online payments</span>
        </div>
      </section>

      <section className="section" id="packages">
        <div className="section-heading">
          <span className="eyebrow">FLIGHT EXPERIENCES</span>
          <h2>Choose Your Flight Package</h2>
          <p>
            Select your preferred flight duration.
            Prices are per passenger for individual bookings.
          </p>
        </div>

        <div className="package-grid">
          {PACKAGES.map((item) => (
            <article
              className="package-card"
              key={item.minutes}
            >
              <span className="package-icon">✈</span>

              <h3>{item.label}</h3>

              <div className="price">
                {money(item.price)}
              </div>

              <p>Per seat</p>

              <hr />

              <p>Custom pickup location</p>
              <p>Flexible destination</p>
              <p>Subject to flight availability</p>

              <a
                href="#booking"
                className="primary-button"
                onClick={() => setDuration(item.minutes)}
              >
                Select Package
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className="private-section">
        <div>
          <span className="eyebrow">
            EXCLUSIVE EXPERIENCE
          </span>

          <h2>Private Helicopter Charter</h2>

          <p>
            Reserve an entire four-seat helicopter for
            your family, friends or business trip.
            Multiple helicopters can be requested
            for larger groups.
          </p>

          <h3>KSh 33,000 / Hour</h3>

          <a
            href="#booking"
            className="primary-button"
            onClick={() => {
              setBookingType("private");
              setDuration(60);
              setSeats(4);
            }}
          >
            Book Private Flight
          </a>
        </div>
      </section>

      <section className="section booking-section" id="booking">
        <div className="section-heading">
          <span className="eyebrow">RESERVATIONS</span>
          <h2>Book Your Helicopter Flight</h2>
          <p>
            Enter your preferred flight details below.
          </p>
        </div>

        <form className="booking-grid" onSubmit={handleBooking}>
          <div className="booking-form">
            <h3>1. Flight Details</h3>

            <div className="form-grid">
              <label>
                Booking Type
                <select
                  value={bookingType}
                  onChange={(event) =>
                    setBookingType(event.target.value)
                  }
                >
                  <option value="individual">
                    Individual / Shared Flight
                  </option>
                  <option value="private">
                    Private Helicopter
                  </option>
                </select>
              </label>

              <label>
                Flight Duration
                <select
                  value={duration}
                  onChange={(event) =>
                    setDuration(Number(event.target.value))
                  }
                >
                  {PACKAGES.map((item) => (
                    <option
                      key={item.minutes}
                      value={item.minutes}
                    >
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Number of Passengers
                <select
                  value={seats}
                  onChange={(event) =>
                    setSeats(Number(event.target.value))
                  }
                >
                  {Array.from({ length: 40 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1} Passenger(s)
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Flight Date
                <input
                  type="date"
                  name="flightDate"
                  required
                />
              </label>

              <label>
                Preferred Departure Time
                <input
                  type="time"
                  name="flightTime"
                  required
                />
              </label>

              <label>
                Pickup Location
                <input
                  name="pickup"
                  placeholder="Enter your pickup location"
                  required
                />
              </label>

              <label>
                Destination
                <input
                  name="destination"
                  placeholder="Enter your destination"
                  required
                />
              </label>

              <label>
                Drop-off Location
                <input
                  name="dropoff"
                  placeholder="Enter your drop-off location"
                  required
                />
              </label>
            </div>

            <h3>2. Customer Details</h3>

            <div className="form-grid">
              <label>
                Full Name
                <input
                  name="fullName"
                  autoComplete="name"
                  placeholder="Enter full name"
                  required
                />
              </label>

              <label>
                Phone Number
                <input
                  type="tel"
                  name="phone"
                  autoComplete="tel"
                  placeholder="07XXXXXXXX"
                  required
                />
              </label>

              <label>
                Email Address
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="Enter email address"
                  required
                />
              </label>

              <label>
                ID / Passport Number
                <input
                  name="identity"
                  placeholder="ID or passport number"
                  required
                />
              </label>
            </div>

            <h3>3. Passenger Manifest</h3>

            {Array.from({ length: seats }, (_, index) => (
              <div className="passenger-card" key={index}>
                <h4>Passenger {index + 1}</h4>

                <div className="form-grid">
                  <label>
                    Full Name
                    <input
                      value={passengers[index]?.name || ""}
                      onChange={(event) =>
                        updatePassenger(
                          index,
                          "name",
                          event.target.value
                        )
                      }
                      placeholder="Passenger name"
                      required
                    />
                  </label>

                  <label>
                    ID / Passport / Travel Document
                    <input
                      value={
                        passengers[index]?.identity || ""
                      }
                      onChange={(event) =>
                        updatePassenger(
                          index,
                          "identity",
                          event.target.value
                        )
                      }
                      placeholder="Document number"
                      required
                    />
                  </label>
                </div>
              </div>
            ))}

            <label>
              Additional Instructions
              <textarea
                name="instructions"
                rows="4"
                placeholder="Any special requests..."
              />
            </label>

            <p className="booking-notice">
              All flights are subject to operator approval,
              aircraft availability, weather conditions,
              passenger weight limits and approved
              landing locations.
            </p>
          </div>

          <aside className="booking-summary">
            <h3>Booking Summary</h3>

            <div className="summary-row">
              <span>Booking Type</span>
              <strong>
                {bookingType === "private"
                  ? "Private"
                  : "Individual"}
              </strong>
            </div>

            <div className="summary-row">
              <span>Duration</span>
              <strong>{selected.label}</strong>
            </div>

            <div className="summary-row">
              <span>Passengers</span>
              <strong>{seats}</strong>
            </div>

            {bookingType === "private" && (
              <div className="summary-row">
                <span>Helicopters Required</span>
                <strong>{helicopters}</strong>
              </div>
            )}

            <div className="summary-row">
              <span>
                {bookingType === "private"
                  ? "Price per Helicopter"
                  : "Price per Seat"}
              </span>

              <strong>
                {money(
                  bookingType === "private"
                    ? privatePrice
                    : selected.price
                )}
              </strong>
            </div>

            <div className="total">
              <span>Estimated Total</span>
              <strong>{money(total)}</strong>
            </div>

            <h4>Payment Method</h4>

            <div className="payment-method">
              <strong>M-PESA</strong>
              <span>Mobile Money</span>
            </div>

            <label>
              M-Pesa Phone Number
              <input
                type="tel"
                name="mpesaPhone"
                placeholder="07XXXXXXXX"
                required
              />
            </label>

            <label className="terms">
              <input type="checkbox" required />
              <span>
                I understand that this is an estimated
                booking and that flight availability
                must be confirmed.
              </span>
            </label>

            <button
              className="primary-button pay-button"
              type="submit"
            >
              Continue to Payment
            </button>

            {message && (
              <p role="status" className="status-message">
                {message}
              </p>
            )}

            <small>
              Payment integration pending. No money will
              be collected through this preview.
            </small>
          </aside>
        </form>
      </section>

      <section className="section about-section" id="about">
        <div className="section-heading">
          <span className="eyebrow">ABOUT US</span>
          <h2>Aviation Nation Kenya</h2>

          <p>
            A helicopter booking platform designed to
            connect passengers with scenic flights,
            private charters and customized aviation
            experiences across Kenya.
          </p>

          <a href="mailto:avationnationkenya@gmail.com">
            avationnationkenya@gmail.com
          </a>
        </div>
      </section>

      <footer className="footer">
        <div>
          <h3>AVIATION NATION KENYA</h3>
          <p>Explore Kenya from above.</p>
        </div>

        <div>
          <h4>Contact Us</h4>
          <a href="mailto:avationnationkenya@gmail.com">
            avationnationkenya@gmail.com
          </a>
          <p>Kenya</p>
        </div>

        <div>
          <h4>Quick Links</h4>
          <a href="#packages">Flight Packages</a>
          <a href="#booking">Book a Flight</a>
          <a href="#about">About Us</a>
        </div>

        <div className="copyright">
          © {new Date().getFullYear()} Aviation Nation Kenya.
          All rights reserved.
        </div>
      </footer>
    </main>
  );
}