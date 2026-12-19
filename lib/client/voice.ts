"use client";
import { useEffect, useRef, useState } from "react";

type SR = { start(): void; stop(): void; abort(): void; lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

/** Dictation: the browser's speech recognition where it exists, a recorded voice note sent to the server otherwise. */
export function useDictation(onText: (t: string) => void) {
  const [mode, setMode] = useState<"none" | "browser" | "server">("none");
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<SR | null>(null);
  const media = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    if (W.SpeechRecognition || W.webkitSpeechRecognition) { setMode("browser"); return; }
    fetch("/api/voice").then((r) => r.json()).then((j) => { if (j.enabled && typeof MediaRecorder !== "undefined") setMode("server"); }).catch(() => {});
  }, []);

  const stop = () => {
    rec.current?.stop();
    if (media.current?.state === "recording") media.current.stop();
    if (timer.current) clearTimeout(timer.current);
  };

  const start = async () => {
    setError(null);
    if (mode === "browser") {
      const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
      const r = new (W.SpeechRecognition || W.webkitSpeechRecognition)!();
      r.lang = navigator.language || "en-US";
      r.continuous = true;
      r.interimResults = false;
      r.onresult = (e) => {
        let t = "";
        for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) t += e.results[i][0].transcript;
        if (t.trim()) onText(t.trim());
      };
      r.onerror = (e) => { if (e.error !== "aborted" && e.error !== "no-speech") setError(e.error === "not-allowed" ? "Allow the microphone to dictate." : "Dictation stopped. Try again."); };
      r.onend = () => setListening(false);
      rec.current = r;
      r.start();
      setListening(true);
      timer.current = setTimeout(stop, 120_000);
      return;
    }
    if (mode === "server") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const m = new MediaRecorder(stream);
        const chunks: Blob[] = [];
        m.ondataavailable = (e) => chunks.push(e.data);
        m.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          setListening(false);
          const blob = new Blob(chunks, { type: m.mimeType || "audio/webm" });
          const fd = new FormData();
          fd.append("audio", blob, "note.webm");
          const res = await fetch("/api/voice", { method: "POST", body: fd });
          const j = await res.json().catch(() => ({}));
          if (res.ok && j.text) onText(j.text); else setError(j.error ?? "We couldn't make out that recording.");
        };
        media.current = m;
        m.start();
        setListening(true);
        timer.current = setTimeout(stop, 110_000);
      } catch {
        setError("Allow the microphone to record a voice note.");
      }
    }
  };

  return { supported: mode !== "none", listening, error, toggle: () => (listening ? stop() : start()) };
}
