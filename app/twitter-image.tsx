import { ImageResponse } from "next/og";
import { MARK_SVG } from "@/components/Logo";
import { interBold } from "@/lib/ogfont";

export const alt = "Ruko Zara: read it before you say yes";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
const src = `data:image/svg+xml;base64,${Buffer.from(MARK_SVG).toString("base64")}`;

export default async function TW() {
  const fonts = await interBold();
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#5577BB", padding: "64px 72px", color: "#F8F1E2", fontFamily: fonts.length ? "Inter" : undefined }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        <img src={src} width={76} height={76} alt="" />
        <div style={{ fontSize: 32, fontWeight: 800, letterSpacing: -0.5 }}>Ruko Zara</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: 112, fontWeight: 800, lineHeight: 0.95, letterSpacing: -4 }}>Read it before</div>
        <div style={{ display: "flex", fontSize: 112, fontWeight: 800, lineHeight: 0.95, letterSpacing: -4 }}>you say&nbsp;<span style={{ color: "#F8C29B" }}>yes.</span></div>
      </div>
      <div style={{ display: "flex", gap: 14 }}>
        {["Overtime: not stated", "54 hours / week", "p.2 · ¶1"].map((t, i) => (
          <div key={t} style={{ display: "flex", fontSize: 28, fontWeight: 800, padding: "12px 24px", borderRadius: 999, background: i === 0 ? "#E16B28" : "#F8F1E2", color: i === 0 ? "#F8F1E2" : "#1A2526" }}>{t}</div>
        ))}
      </div>
    </div>,
    { ...size, fonts },
  );
}
