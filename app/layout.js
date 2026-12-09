import "./globals.css";

export const metadata = {
  title: "Aviation Nation Kenya | Helicopter Bookings",
  description:
    "Explore helicopter flights across Kenya. Request individual seats, private flights and group bookings with flexible pickup and destination locations.",
  applicationName: "Aviation Nation Kenya",
  keywords: [
    "Aviation Nation Kenya",
    "Helicopter Kenya",
    "Helicopter Booking",
    "Private Helicopter Charter",
    "Scenic Flights Kenya"
  ],
  robots: {
    index: true,
    follow: true
  },
  openGraph: {
    title: "Aviation Nation Kenya",
    description:
      "Explore Kenya from the skies with Aviation Nation Kenya.",
    type: "website",
    locale: "en_KE"
  }
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#071525"
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}