import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lotus Hospital — Care that stays connected",
  description: "Lotus Hospital appointments, medical records, prescriptions and secure doctor messaging in one calm healthcare workspace.",
  metadataBase: new URL("https://aroha-health-care.gsramadurai1.chatgpt.site"),
  openGraph: { title: "Lotus Hospital", description: "Care that stays connected.", images: ["/og.png"] },
  twitter: { card: "summary_large_image", title: "Lotus Hospital", description: "Care that stays connected.", images: ["/og.png"] },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
