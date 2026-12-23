import type { Metadata } from "next";
import "@fontsource/unbounded/800.css";
import "@fontsource-variable/rubik";
import "./globals.css";

export const metadata: Metadata = {
  title: "ANON SKIES",
  description: "Мультиплеерная воксельная игра на летающем острове",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
