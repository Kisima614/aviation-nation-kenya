"use client";

import { useState } from "react";

const PACKAGES = [
  { minutes: 45, price: 10500, label: "45 Minutes" },
  { minutes: 60, price: 15000, label: "1 Hour" },
  { minutes: 120, price: 25000, label: "2 Hours" }
];

const GALLERY = [
  {
    image: "/images/helicopter.jpg",
    title: "Helicopter Experience",
    description: "Discover Kenya from above."
  },
  {
    image: "/images/fleet.jpg",
    title: "Helicopter Aviation",
    description: "Explore helicopter travel."
  },
  {
    image: "/images/private-helicopter.jpg",
    title: "Private Charter",
    description: "Personalized flight experiences."
  },
  {
    image: "/images/helicopter-white.jpg",
    title: "Scenic Flights",
    description: "Explore new destinations."
  },
  {
    image: "/images/interior.jpg",
    title: "Passenger Cabin",
    description: "A preview of helicopter seating."
  }
];

const money = (amount) =>
  "KSh " + amount.toLocaleString("en-KE");

export default function Home() {
  const [duration, setDuration] = useState(60);
  const [bookingType, setBookingType] = useState("individual");
  const [seats, setSeats] = useState(1);
  const [passengers, setPassengers] = useState([]);
  const [message, setMessage] = useState("");
  const [activeImage, setActiveImage] = useState(null);

  const selected = PACKAGES.find(
    (item) => item.minutes === duration
  );

  const privatePrice = Math.round(
    33000 * (selected.price / 15000)
  );

  const helicopters = Math.ceil(seats / 4);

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
        <a href="#home" className="brand">
          <span className="brand-icon">✈</span>
          <div>
            AVIATION NATION
            <small>KENYA</small>
          </div>
        </a>

        <nav>
          <a href="#home">Home</a>
          <a href="#packages">Flights</a>
          <a href="#gallery">Gallery</a>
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
            and customized destinations.
          </p>

          <div className="hero-actions">
            <a href="#booking" className="primary-button">
              Book Your Flight
            </a>

            <a href="#gallery" className="secondary-button">
              Explore Helicopters
            </a>
          </div>

          <div className="hero-price">
            Flights from <strong>KSh 10,500</strong> per seat
          </div>
        </div>
      </section>

      <section className="features">
        <div>
          <strong>Individual Seats</strong>
          <span>Flexible passenger bookings</span>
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
          <span>Payment integration pending</span>
        </div>
      </section>

      <section className="section" id="packages">
        <div className="section-heading">
          <span className="eyebrow">
            FLIGHT EXPERIENCES
          </span>

          <h2>Choose Your Flight Package</h2>

          <p>
            Select your preferred duration.
            Individual prices are per passenger.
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

              <p>Per passenger</p>

              <hr />

              <p>Custom pickup location</p>
              <p>Flexible destination</p>
              <p>Individual and group bookings</p>
              <p>Subject to flight availability</p>

              <a
                href="#booking"
                className="primary-button"
                onClick={() => {
                  setDuration(item.minutes);
                  setBookingType("individual");
                }}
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
            Request an entire helicopter for your family,
            friends, special occasion or business trip.
            Multiple helicopters can be requested for
            larger groups.
          </p>

          <h3>KSh 33,000 / Hour</h3>

          <a
            href="#booking"
            className="primary-button"
            onClick={() => {
              setBookingType("private");
              setDuration(60);
              setSeats(3);
            }}
          >
            Book Private Flight
          </a>
        </div>
      </section>

      <section className="section" id="gallery">
        <div className="section-heading">
          <span className="eyebrow">
            AVIATION EXPERIENCE
          </span>

          <h2>Helicopter Gallery</h2>

          <p>
            Explore helicopter designs, private flight
            experiences and passenger cabins.
            Images are illustrative and do not guarantee
            a particular aircraft or operator.
          </p>
        </div>

        <div className="gallery-grid">
          {GALLERY.map((item) => (
            <article
              className="gallery-card"
              key={item.image}
            >
              <button
                type="button"
                className="gallery-image-button"
                onClick={() => setActiveImage(item)}
                aria-label={"View " + item.title}
              >
                <img
                  src={item.image}
                  alt={item.title}
                  loading="lazy"
                />
              </button>

              <div className="gallery-description">
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {activeImage && (
        <div
          className="image-modal"
          role="dialog"
          aria-modal="true"
          aria-label={activeImage.title}
          onClick={() => setActiveImage(null)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setActiveImage(null);
            }
          }}
        >
          <button
            type="button"
            className="close-image"
            aria-label="Close photograph"
            autoFocus
            onClick={() => setActiveImage(null)}
          >
            ×
          </button>

          <img
            src={activeImage.image}
            alt={activeImage.title}
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}

      <section className="cabin-section">
        <div className="cabin-image">
          <img
            src="/images/interior.jpg"
            alt="Helicopter passenger cabin"
            loading="lazy"
          />
        </div>

        <div className="cabin-content">
          <span className="eyebrow">
            PASSENGER EXPERIENCE
          </span>

          <h2>Experience Helicopter Travel</h2>

          <p>
            Enjoy a unique perspective of Kenya through
            scenic flights and customized travel experiences.
          </p>

          <p>
            Aircraft seating, passenger capacity and cabin
            configuration depend on the assigned helicopter
            and operator approval.
          </p>

          <a href="#booking" className="primary-button">
            Plan Your Flight
          </a>
        </div>
      </section>

      <section className="section booking-section" id="booking">
        <div className="section-heading">
          <span className="eyebrow">
            RESERVATIONS
          </span>

          <h2>Book Your Helicopter Flight</h2>

          <p>
            Enter your preferred flight details below.
          </p>
        </div>

        <form
          className="booking-grid"
          onSubmit={handleBooking}
        >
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
                Preferred Departure Time (EAT)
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
                  placeholder="Enter pickup location"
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
                  placeholder="Enter drop-off location"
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
              <div
                className="passenger-card"
                key={index}
              >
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
                    ID / Passport Number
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
              Preview only. Use sample details, not real
              identity document numbers. All flights are
              subject to licensed operator approval,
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
                <span>Estimated Helicopters</span>
                <strong>{helicopters}</strong>
              </div>
            )}

            {bookingType === "private" && (
              <div className="summary-row">
                <span>Reservation Type</span>
                <strong>Entire Aircraft</strong>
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
                I understand that prices are estimates
                and flight availability must be confirmed.
              </span>
            </label>

            <button
              className="primary-button pay-button"
              type="submit"
            >
              Continue to Payment
            </button>

            {message && (
              <p
                role="status"
                className="status-message"
              >
                {message}
              </p>
            )}

            <small>
              Preview mode. Payment processing and
              booking confirmation are not yet enabled.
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
          <a href="#gallery">Helicopter Gallery</a>
          <a href="#booking">Book a Flight</a>
          <a href="#about">About Us</a>
        </div>

        <div className="copyright">
          © {new Date().getFullYear()} Aviation Nation Kenya.
          All rights reserved.
        </div>
      </footer>

      <style jsx global>{`
        .gallery-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 22px;
        }

        .gallery-card {
          background: white;
          border: 1px solid #dce3eb;
          border-radius: 14px;
          overflow: hidden;
          box-shadow: 0 8px 25px #07152510;
        }

        .gallery-image-button {
          display: block;
          width: 100%;
          padding: 0;
          border: 0;
          background: #071525;
          overflow: hidden;
        }

        .gallery-card img {
          display: block;
          width: 100%;
          height: 300px;
          object-fit: cover;
          transition: transform 0.4s ease;
        }

        .gallery-card img:hover {
          transform: scale(1.05);
        }

        .gallery-description {
          padding: 20px;
        }

        .gallery-description h3 {
          color: #071525;
          margin: 0 0 8px;
          font-size: 20px;
        }

        .gallery-description p {
          color: #667589;
          font-size: 14px;
          margin: 0;
        }

        .cabin-section {
          display: grid;
          grid-template-columns: 1fr 1fr;
          background: #071525;
          color: white;
          align-items: stretch;
        }

        .cabin-image img {
          width: 100%;
          height: 100%;
          max-height: 550px;
          min-height: 400px;
          object-fit: cover;
          display: block;
        }

        .cabin-content {
          padding: 60px 10%;
          align-self: center;
        }

        .cabin-content .eyebrow {
          color: #f2d596;
        }

        .cabin-content h2 {
          font-size: clamp(30px, 4vw, 45px);
          line-height: 1.2;
        }

        .cabin-content p {
          color: #d0d9e4;
        }

        .cabin-content .primary-button {
          margin-top: 20px;
        }

        .image-modal {
          position: fixed;
          inset: 0;
          z-index: 9999;
          background: rgba(0, 0, 0, 0.94);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
        }

        .image-modal img {
          max-width: 95%;
          max-height: 85vh;
          object-fit: contain;
          border-radius: 8px;
        }

        .close-image {
          position: absolute;
          top: 15px;
          right: 20px;
          background: transparent;
          border: 0;
          color: white;
          font-size: 45px;
          cursor: pointer;
        }

        @media (max-width: 900px) {
          .gallery-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .gallery-card img {
            height: 260px;
          }
        }

        @media (max-width: 600px) {
          .gallery-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
          }

          .gallery-card img {
            height: 220px;
          }

          .gallery-description {
            padding: 12px;
          }

          .gallery-description h3 {
            font-size: 15px;
          }

          .gallery-description p {
            font-size: 12px;
          }

          .gallery-card:last-child {
            grid-column: 1 / -1;
          }

          .gallery-card:last-child img {
            height: 320px;
          }

          .cabin-section {
            grid-template-columns: 1fr;
          }

          .cabin-image img {
            min-height: 0;
            height: 350px;
          }

          .cabin-content {
            padding: 35px 6%;
          }
        }
      `}</style>
    </main>
  );
}