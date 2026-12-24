import { HOME_PATH } from "@/lib/appPath";
import type { MetadataRoute } from "next";

/** Lets Miradhana install to the iPhone home screen (Share › Add to Home Screen) and run full-screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Miradhana",
    short_name: "Miradhana",
    description: "Plan your future wealth: mutual funds, SIPs, stocks, budget and tax in one self-hosted planner.",
    start_url: HOME_PATH,
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any", purpose: "any" },
      { src: "/apple-icon", type: "image/png", sizes: "180x180" },
    ],
  };
}
