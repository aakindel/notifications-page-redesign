import localFont from "next/font/local";

/* Google's Latin variable files, self-hosted so the dev server never downloads
   them. Characters outside these files use the fallback font. */
export const fontSans = localFont({
  src: "./geist-latin.woff2",
  display: "swap",
  weight: "100 900",
  style: "normal",
  preload: true,
  variable: "--font-sans",
});

export const fontMono = localFont({
  src: "./geist-mono-latin.woff2",
  display: "swap",
  weight: "100 900",
  style: "normal",
  preload: true,
  variable: "--font-mono",
});

export const fontInter = localFont({
  src: "./inter-latin.woff2",
  display: "swap",
  weight: "100 900",
  style: "normal",
  preload: true,
  variable: "--font-inter",
});
