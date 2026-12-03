"use client";
import { useEffect, useRef, useState, FormEvent } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Msg = { role: "user" | "assistant"; content: string };
const API = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "");

async function token() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? "";
}

function BotAvatar() {
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-sm shadow-indigo-500/30">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
      </svg>
    </div>
  );
}

function UserAvatar() {
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600">
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
      </svg>
    </div>
  );
}

function TypingDots() {
  return (
    <div className="flex items-end gap-2.5">
      <BotAvatar />
      <div className="flex items-center gap-1 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 shadow-sm">
        {[0, 150, 300].map(d => (
          <span
            key={d}
            className="h-2 w-2 animate-bounce rounded-full bg-slate-400"
            style={{ animationDelay: `${d}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Msg[]>([
    { role: "assistant", content: "Hi! Describe your IT problem and I'll help you fix it." },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState<{ id: number; title: string }[]>([]);
  const [escalate, setEscalate] = useState(false);
  const [msg, setMsg] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || busy) return;
    const next = [...messages, { role: "user" as const, content: input }];
    setMessages(next);
    setInput("");
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`${API}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await token()}` },
        body: JSON.stringify({ messages: next }),
      });
      if (res.status === 401) throw new Error("Please sign in first at /tickets");
      if (!res.ok) throw new Error(await res.text());
      const d = await res.json();
      setMessages([...next, { role: "assistant", content: d.reply }]);
      setSources(d.sources);
      setEscalate(d.needs_ticket);
    } catch (err: any) {
      setMsg(err.message);
    }
    setBusy(false);
  }

  async function createTicket() {
    const userText = messages.filter(m => m.role === "user").map(m => m.content);
    const title = userText[0].slice(0, 80);
    const description = messages.map(m => `${m.role}: ${m.content}`).join("\n");
    try {
      const res = await fetch(`${API}/classify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description }),
      });
      const ai = await res.json();
      const { error } = await supabase.from("tickets").insert({
        title, description,
        category: ai.category, urgency: ai.urgency,
        affected_service: ai.affected_service, routed_team: ai.routed_team,
        ai_confidence: ai.confidence, ai_summary: ai.summary,
        status: ai.needs_human_review ? "open" : "assigned",
      });
      if (error) throw error;
      setMsg("Ticket created. The IT team will follow up.");
      setEscalate(false);
    } catch (err: any) {
      setMsg(err.message);
    }
  }

  const isSuccess = msg.startsWith("Ticket created");

  return (
    <div className="flex h-screen flex-col bg-slate-50">
      {/* Header */}
      <header className="border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <BotAvatar />
            <div className="leading-tight">
              <h1 className="text-base font-bold tracking-tight text-slate-900">AI Troubleshooting</h1>
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                NexDesk assistant
              </p>
            </div>
          </div>
          <Link
            href="/tickets"
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5M12 19l-7-7 7-7" />
            </svg>
            Back to tickets
          </Link>
        </div>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-5 px-6 py-6">
          {messages.map((m, i) => {
            const isUser = m.role === "user";
            return (
              <div key={i} className={`flex items-end gap-2.5 ${isUser ? "flex-row-reverse" : ""}`}>
                {isUser ? <UserAvatar /> : <BotAvatar />}
                <div
                  className={`max-w-[80%] whitespace-pre-wrap px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
                    isUser
                      ? "rounded-2xl rounded-br-md bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-indigo-500/20"
                      : "rounded-2xl rounded-bl-md border border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  {m.content}
                </div>
              </div>
            );
          })}
          {busy && <TypingDots />}
          <div ref={bottom} />
        </div>
      </div>

      {/* Composer */}
      <footer className="border-t border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto max-w-3xl space-y-3 px-6 py-4">
          {sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-medium text-slate-500">Based on</span>
              {sources.map(s => (
                <span
                  key={s.id}
                  className="rounded-md bg-indigo-50 px-2 py-1 font-medium text-indigo-700 ring-1 ring-inset ring-indigo-600/20"
                >
                  {s.title}
                </span>
              ))}
            </div>
          )}

          {messages.length > 1 && (
            <button
              onClick={createTicket}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                escalate
                  ? "bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-md shadow-orange-500/25 hover:from-orange-600 hover:to-amber-600"
                  : "border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
              }`}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
              {escalate ? "This needs IT: create a ticket" : "Still not fixed? Create a ticket"}
            </button>
          )}

          {msg && (
            <p
              className={`rounded-lg px-3 py-2 text-sm ring-1 ring-inset ${
                isSuccess
                  ? "bg-emerald-50 text-emerald-700 ring-emerald-600/10"
                  : "bg-red-50 text-red-600 ring-red-600/10"
              }`}
            >
              {msg}
            </p>
          )}

          <form onSubmit={send} className="flex items-center gap-2">
            <input
              className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
              placeholder="Describe your problem..."
              value={input}
              onChange={e => setInput(e.target.value)}
            />
            <button
              disabled={busy || !input.trim()}
              aria-label="Send"
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-md shadow-indigo-500/25 transition hover:from-indigo-700 hover:to-blue-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
              </svg>
            </button>
          </form>
        </div>
      </footer>
    </div>
  );
}