import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

/* Outfit (SIL Open Font License), din kitul de brand al lui Flo */
const outfit = localFont({
  src: "./fonts/outfit/Outfit-VariableFont_wght.ttf",
  variable: "--font-outfit",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "VISUALIZE",
  description: "Tracking video la festivaluri: cozi, standuri, siguranță, mulțime",
  /* favicon: app/icon.svg = iconița color a lui Flo (originalul, nemodificat) */
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ro" className={`${outfit.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
