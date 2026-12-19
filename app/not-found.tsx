import { Mark } from "@/components/Logo";
export default function NotFound() {
  return (
    <main className="wrap" style={{ textAlign: "center", color: "var(--cream)", paddingTop: 120 }}>
      <Mark size={72} />
      <h1 className="display" style={{ fontSize: 56, margin: "18px 0 8px" }}>Ruko zara.</h1>
      <p>This page isn&apos;t here. The one that reads your documents is.</p>
      <a className="pill cream" href="/" style={{ display: "inline-block", marginTop: 18, textDecoration: "none" }}>Back to Ruko Zara</a>
    </main>
  );
}
