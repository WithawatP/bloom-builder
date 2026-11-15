import { Literata, Noto_Sans_Thai, Noto_Serif_Thai, Plus_Jakarta_Sans } from 'next/font/google';

// Self-hosted at build time by next/font. Each font exposes a CSS variable that the
// --font-display / --font-body stacks in globals.css reference. Apply `fontVariables`
// to <html>. Literata and Plus Jakarta Sans have no Thai glyphs, so the Noto Thai fonts
// (thai subset only) follow them in the stack and render Thai text.

const literata = Literata({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-literata',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
});

const notoSerifThai = Noto_Serif_Thai({
  subsets: ['thai'],
  variable: '--font-noto-serif-thai',
  display: 'swap',
});

const notoSansThai = Noto_Sans_Thai({
  subsets: ['thai'],
  variable: '--font-noto-sans-thai',
  display: 'swap',
});

export const fontVariables = [
  literata.variable,
  plusJakartaSans.variable,
  notoSerifThai.variable,
  notoSansThai.variable,
].join(' ');
