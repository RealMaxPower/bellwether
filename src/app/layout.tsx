import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { ThemeProvider } from "@/components/theme-provider";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

// next/font downloads these at build time and serves them from this site, so
// a visitor's browser makes no request to Google and no stylesheet blocks the
// first paint. They were a <link> to fonts.googleapis.com. Same families and
// axes as before: Source Serif 4 roman + italic with the optical-size axis,
// Inter, JetBrains Mono, all variable-weight. Each sets the CSS variable that
// globals.css builds the font stacks from.
//
// adjustFontFallback is off on purpose. It puts a size-adjusted Arial or Times
// ("Inter Fallback" and so on) second in each stack, and the arrows used all
// over the site (→) are not in these fonts' Latin files, so they would be
// drawn from that face instead of the system UI fonts they come from today.
const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-source-serif",
});
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-inter",
});
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  // The template applies to the routes below this one. The home page is in this
  // segment, so it sets its whole title itself.
  title: {
    default: "Bellwether — atlas of the ISM PMI",
    template: "%s — Bellwether",
  },
  description:
    "Interactive atlas of the ISM PMI suite — Manufacturing 1948→present, Services 1997→present — alongside US economic policy. Three economist views per policy event. Free, no signup.",
  metadataBase: new URL(SITE_URL),
  // The 1200x630 OpenGraph card and Twitter summary_large_image are generated
  // by src/app/opengraph-image.tsx (and Next.js fans that out to the twitter
  // tags automatically) so every share-link preview has a proper rendered
  // image rather than an SVG icon.
  openGraph: {
    title: "Bellwether",
    description:
      "Interactive atlas of the ISM PMI suite — Manufacturing 1948→present, Services 1997→present — alongside US economic policy.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Bellwether",
    description:
      "Interactive atlas of the ISM PMI suite — Manufacturing 1948→present, Services 1997→present — alongside US economic policy.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${sourceSerif.variable} ${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-paper text-ink-700">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          <SiteHeader />
          <main className="min-h-[calc(100vh-12rem)]">{children}</main>
          <SiteFooter />
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
