"use client";
import { useRef, useState } from "react";
import { DECISION_LABELS, DECISION_TYPES, type DecisionType } from "@/lib/types";

export type Picked = { file?: File; text?: string; name: string };

export const SAMPLE_MESSAGE = `PayKar Alert: Dear customer, your PayKar wallet will be BLOCKED today at 6 PM due to incomplete verification. To keep your account active, verify now at http://paykar-verify.example/kyc and enter your CNIC number and the 6-digit OTP you receive. A one-time verification fee of Rs. 500 applies. Do not ignore this message.
- PayKar Support Team`;

type HistItem = { id: string; title: string; verdictLine: string; createdAt: string; flags: number };

export function Home(props: {
  onRun: (items: Picked[], decisionType: DecisionType | null, context: string) => void;
  onSample: (kind: "offer" | "message") => void;
  onOpen: (id: string) => void;
  history: HistItem[];
  error: string | null;
}) {
  const [items, setItems] = useState<Picked[]>([]);
  const [text, setText] = useState("");
  const [type, setType] = useState<string>("");
  const [ctx, setCtx] = useState("");
  const [over, setOver] = useState(false);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const add = (files: FileList | null) => {
    if (!files) return;
    const next: Picked[] = [];
    for (const f of Array.from(files)) {
      if (f.size > 20 * 1024 * 1024) { setLocalErr(`"${f.name}" is over 20 MB.`); continue; }
      if (!/(pdf|png|jpe?g|webp|plain)$/i.test(f.type) && !/\.(pdf|png|jpe?g|webp|txt)$/i.test(f.name)) {
        setLocalErr(`"${f.name}" isn't a PDF, image or text file.`); continue;
      }
      next.push({ file: f, name: f.name });
    }
    setItems((cur) => [...cur, ...next].slice(0, 3));
  };

  const run = () => {
    const all = [...items];
    if (text.trim()) all.push({ text: text.trim(), name: "Pasted text" });
    if (!all.length) { setLocalErr("Add a file or paste some text first."); return; }
    setLocalErr(null);
    props.onRun(all.slice(0, 3), (type || null) as DecisionType | null, ctx.trim());
  };

  return (
    <>
      <section className="hero">
        <h1 className="display">Ruko zara.</h1>
        <div className="tag">Think twice. Know better.</div>
        <p>About to sign, pay, accept or reply? Drop it here first. Ruko Zara shows what it says, what it leaves out, and what to ask, with the exact line behind every flag.</p>
      </section>

      <div className="card">
        <div
          className={`drop ${over ? "over" : ""}`}
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
          role="button" tabIndex={0}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") input.current?.click(); }}
        >
          <strong>Drop an offer letter, bill, contract or screenshot</strong>
          <small>PDF, photo or screenshot · up to 20 MB · up to 3 at once</small>
          <input ref={input} type="file" hidden multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,application/pdf,image/*,text/plain" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        </div>
        {items.length > 0 && (
          <div className="files">
            {items.map((it, i) => (
              <div className="file" key={i}>
                <span>{it.name}</span>
                <button aria-label={`Remove ${it.name}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</button>
              </div>
            ))}
          </div>
        )}
        <div className="or">or paste it</div>
        <textarea className="paste" placeholder="Paste a message, a listing or the terms you were sent…" value={text} onChange={(e) => setText(e.target.value)} maxLength={60000} />
        <div className="row" style={{ marginTop: 14 }}>
          <div className="field">
            <label htmlFor="dt">What is it?</label>
            <select id="dt" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">Work it out for me</option>
              {DECISION_TYPES.map((t) => <option key={t} value={t}>{DECISION_LABELS[t]}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: 2 }}>
            <label htmlFor="cx">Anything we should know? (optional)</label>
            <input id="cx" placeholder="e.g. This would replace my current job" value={ctx} onChange={(e) => setCtx(e.target.value)} maxLength={300} />
          </div>
        </div>
        <div className="row" style={{ marginTop: 18, justifyContent: "space-between" }}>
          <div className="chips">
            <button className="sample" onClick={() => props.onSample("offer")}>Try a sample job offer</button>
            <button className="sample" onClick={() => props.onSample("message")}>Try a suspicious message</button>
          </div>
          <button className="pill fill" onClick={run}>Check it</button>
        </div>
        {(localErr || props.error) && <div className="error">{localErr || props.error}</div>}
        <p className="note" style={{ marginTop: 16, marginBottom: 0 }}>
          Your file is read in your browser; only its text is sent for analysis, and nothing is stored on our servers. Reports are saved on this device until you delete them. Ruko Zara describes and flags. It isn't legal or financial advice, and it never decides for you.
        </p>
      </div>

      {props.history.length > 0 && (
        <div className="card history">
          <h3>Your saved reviews</h3>
          {props.history.map((h) => (
            <button className="hist" key={h.id} onClick={() => props.onOpen(h.id)}>
              <span>
                <span className="ht">{h.title}</span>
                <br />
                <span className="hs">{h.verdictLine}</span>
              </span>
              <span className="hs mono">{new Date(h.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {h.flags} flag{h.flags === 1 ? "" : "s"}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
