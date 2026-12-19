"use client";
import { useRef, useState } from "react";
import { DECISION_LABELS, DECISION_TYPES, type DecisionType } from "@/lib/types";
import { useDictation } from "@/lib/client/voice";

export type Picked = { file?: File; text?: string; name: string };

export const SAMPLE_MESSAGE = `PayKar Alert: Dear customer, your PayKar wallet will be BLOCKED today at 6 PM due to incomplete verification. To keep your account active, verify now at http://paykar-verify.example/kyc and enter your CNIC number and the 6-digit OTP you receive. A one-time verification fee of Rs. 500 applies. Do not ignore this message.
- PayKar Support Team`;

type HistItem = { id: string; title: string; verdictLine: string; createdAt: string; flags: number };

const MAX_FILE = 15 * 1024 * 1024;

export function Home(props: {
  onRun: (items: Picked[], decisionType: DecisionType | null, context: string) => void;
  onSample: (kind: "offer" | "message" | "compare") => void;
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
  const voice = useDictation((t) => setText((cur) => (cur ? `${cur.trimEnd()} ${t}` : t)));

  const add = (files: FileList | null) => {
    if (!files) return;
    setLocalErr(null);
    const next: Picked[] = [];
    for (const f of Array.from(files)) {
      if (f.size > MAX_FILE) { setLocalErr(`"${f.name}" is over 15 MB.`); continue; }
      if (!/(pdf|png|jpe?g|webp|plain)$/i.test(f.type) && !/\.(pdf|png|jpe?g|webp|txt)$/i.test(f.name)) {
        setLocalErr(`"${f.name}" isn't a PDF, photo, screenshot or text file.`); continue;
      }
      next.push({ file: f, name: f.name });
    }
    setItems((cur) => {
      const all = [...cur, ...next];
      if (all.length > 3) setLocalErr("Up to three documents at a time.");
      return all.slice(0, 3);
    });
  };

  const run = () => {
    const all = [...items];
    if (text.trim()) all.push({ text: text.trim(), name: "Pasted text" });
    if (!all.length) { setLocalErr("Drop in a file or paste some text first."); return; }
    if (text.trim() && text.trim().length < 40 && !items.length) { setLocalErr("That's a bit short to review. Paste the whole message or terms."); return; }
    setLocalErr(null);
    props.onRun(all.slice(0, 3), (type || null) as DecisionType | null, ctx.trim());
  };

  return (
    <>
      <section className="hero">
        <div className="eyebrow enter" style={{ ["--i" as string]: 0 }}>Think twice · know better</div>
        <h1 className="display enter" style={{ ["--i" as string]: 1 }}>Read it before<br />you say <em>yes.</em></h1>
        <p className="enter" style={{ ["--i" as string]: 2 }}>Offer letter, rental agreement, a bill, or that &ldquo;urgent&rdquo; message from the bank. Ruko Zara shows what it says, what it quietly leaves out, and what to ask, with the exact line behind every flag.</p>
      </section>

      <div className="card enter" style={{ ["--i" as string]: 3 }}>
        <div
          className={`drop ${over ? "over" : ""}`}
          onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
          role="button" tabIndex={0} aria-label="Choose files to check"
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
        >
          <span className="dropicon" aria-hidden>↑</span>
          <strong>Drop it here, or tap to choose</strong>
          <small>PDF, photo or screenshot · up to 3 files · compare two offers side by side</small>
          <input ref={input} type="file" hidden multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,application/pdf,image/png,image/jpeg,image/webp,text/plain" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        </div>
        {items.length > 0 && (
          <div className="files">
            {items.map((it, i) => (
              <div className="file" key={`${it.name}-${i}`}>
                <span>{it.name}</span>
                <button aria-label={`Remove ${it.name}`} onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</button>
              </div>
            ))}
          </div>
        )}
        <div className="or">or paste it{voice.supported ? ", or say it" : ""}</div>
        <div className="pastewrap">
          <label htmlFor="paste" className="sr">Paste text to check</label>
          <textarea id="paste" className="paste" placeholder="Paste a message, a listing, or the terms you were sent…" value={text} onChange={(e) => setText(e.target.value)} maxLength={40000} />
          {voice.supported && (
            <button className={`mic ${voice.listening ? "on" : ""}`} onClick={voice.toggle} aria-pressed={voice.listening} aria-label={voice.listening ? "Stop dictating" : "Dictate instead"} title={voice.listening ? "Stop" : "Say it instead"}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
            </button>
          )}
        </div>
        {voice.listening && <div className="note" style={{ marginTop: 6 }}>Listening… tap the mic again when you&apos;re done.</div>}
        {voice.error && <div className="note" style={{ marginTop: 6, color: "var(--orange)" }}>{voice.error}</div>}
        <div className="row" style={{ marginTop: 14 }}>
          <div className="field">
            <label htmlFor="dt">What is it?</label>
            <select id="dt" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">Work it out for me</option>
              {DECISION_TYPES.map((t) => <option key={t} value={t}>{DECISION_LABELS[t]}</option>)}
            </select>
          </div>
          <div className="field" style={{ flex: 2 }}>
            <label htmlFor="cx">Anything we should know? <span style={{ fontWeight: 400 }}>(optional)</span></label>
            <input id="cx" placeholder="e.g. This would replace my current job" value={ctx} onChange={(e) => setCtx(e.target.value)} maxLength={300} />
          </div>
        </div>
        <div className="row" style={{ marginTop: 18, justifyContent: "space-between" }}>
          <div className="chips">
            <button className="sample" onClick={() => props.onSample("offer")}><b>Try</b> a job offer</button>
            <button className="sample" onClick={() => props.onSample("message")}><b>Try</b> a sketchy message</button>
            <button className="sample" onClick={() => props.onSample("compare")}><b>Compare</b> two offers</button>
          </div>
          <button className="pill fill big" onClick={run}>Check it first →</button>
        </div>
        {(localErr || props.error) && <div className="error" role="alert">{localErr || props.error}</div>}
      </div>

      <div className="steps">
        {[
          ["01", "Drop it in", "A PDF, a photo of the page, a screenshot, or pasted text."],
          ["02", "Every line, checked", "Each fact must quote your document. Anything it can't find in your file is thrown out."],
          ["03", "Know before you sign", "What's risky, what's missing, and questions you can send as they are."],
        ].map(([n, b, s], i) => (
          <div className="step enter" key={n} style={{ ["--i" as string]: 4 + i }}>
            <div className="n">{n}</div><b>{b}</b><span>{s}</span>
          </div>
        ))}
      </div>

      {props.history.length > 0 && (
        <div className="card history enter" style={{ marginTop: 14, ["--i" as string]: 7 }}>
          <h3>Your reviews</h3>
          {props.history.map((h) => (
            <button className="hist" key={h.id} onClick={() => props.onOpen(h.id)}>
              <span>
                <span className="ht">{h.title}</span><br />
                <span className="hs">{h.verdictLine}</span>
              </span>
              <span className="hs mono" style={{ whiteSpace: "nowrap" }}>{new Date(h.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {h.flags} flag{h.flags === 1 ? "" : "s"}</span>
            </button>
          ))}
          <p className="note" style={{ margin: "8px 0 0" }}>Saved on this device only.</p>
        </div>
      )}
    </>
  );
}
