// Fonts are self-hosted (no requests to Google from visitors' browsers).
import "@fontsource/space-grotesk/300.css";
import "@fontsource/space-grotesk/400.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "./globals.css";

export const metadata = {
  title: "Ratio: case briefs with every quote checked",
  description:
    "Search any U.S. court opinion, paste one, or upload a PDF. Ratio writes a full case brief and checks every supporting quote against the opinion.",
  openGraph: {
    title: "Ratio",
    description: "Find the reason the court decided. AI case briefs with every quote checked.",
    type: "website",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
