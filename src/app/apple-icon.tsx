import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** iOS home-screen icon (iOS ignores SVG icons): the logo (sun, star and two horizon lines) on black, square corners because iOS rounds them. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#000000" }}>
        <svg width="180" height="180" viewBox="0 0 64 64">
          <path d="M32 12.3l1.7 3.7 3.7 1.7-3.7 1.7L32 23.1l-1.7-3.7-3.7-1.7 3.7-1.7z" fill="#3fbcf5" />
          <path d="M19 42.8a13 13 0 0 1 26 0z" fill="#f5af17" />
          <path d="M5.8 42.8h52.4v2.1H5.8zM14.6 49.4h34.8v2.1H14.6z" fill="#ffffff" />
        </svg>
      </div>
    ),
    size,
  );
}
