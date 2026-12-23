import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** iOS home-screen icon (iOS ignores SVG icons): the rising sun over two horizon lines, violet and cyan on black. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#000000" }}>
        <svg width="150" height="150" viewBox="0 0 64 64">
          <path d="M17 41a15 15 0 0 1 30 0z" fill="#ffc933" />
          <rect x="10" y="44" width="44" height="4" rx="2" fill="#faf8f1" opacity="0.7" />
          <rect x="18" y="51" width="28" height="4" rx="2" fill="#faf8f1" opacity="0.4" />
          <circle cx="32" cy="14" r="3.5" fill="#4d8dff" />
        </svg>
      </div>
    ),
    size,
  );
}
