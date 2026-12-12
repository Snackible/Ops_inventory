import type { MetadataRoute } from "next";

// The web app manifest — what makes the app installable. Colors mirror the
// themeColor already set in app/layout.tsx so the splash/chrome matches.
export const manifestConfig: MetadataRoute.Manifest = {
  name: "Ops Inventory · Snackible",
  short_name: "Ops Inventory",
  description: "Snackible operations: inward, packing, hampers, QC and dispatch.",
  start_url: "/",
  scope: "/",
  display: "standalone",
  orientation: "portrait",
  background_color: "#faf5ea",
  theme_color: "#faf5ea",
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
};
