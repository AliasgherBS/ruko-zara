import { ImageResponse } from "next/og";
import { MARK_SVG } from "@/components/Logo";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";
const src = `data:image/svg+xml;base64,${Buffer.from(MARK_SVG).toString("base64")}`;

export default function Icon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#5577BB", borderRadius: 14 }}>
      <img src={src} width={54} height={54} alt="" />
    </div>,
    size,
  );
}
