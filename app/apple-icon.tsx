import { ImageResponse } from "next/og";
import { MARK_SVG } from "@/components/Logo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";
const src = `data:image/svg+xml;base64,${Buffer.from(MARK_SVG).toString("base64")}`;

export default function AppleIcon() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#5577BB" }}>
      <img src={src} width={140} height={140} alt="" />
    </div>,
    size,
  );
}
