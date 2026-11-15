import { Lexend, Mitr } from 'next/font/google';

// Self-hosted at build time by next/font (DESIGN.md §3, §11). Lexend covers Latin and digits,
// Mitr covers Thai; the --font-sans stack in globals.css lists Lexend first so the browser
// picks Mitr only for Thai glyphs. Mitr stops at 500 — never use a heavier weight on Thai text.

const lexend = Lexend({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600'],
  variable: '--font-lexend',
  display: 'swap',
});

const mitr = Mitr({
  subsets: ['thai', 'latin'],
  weight: ['300', '400', '500'],
  variable: '--font-mitr',
  display: 'swap',
});

/** Apply to <html>. */
export const fontVariables = `${lexend.variable} ${mitr.variable}`;
