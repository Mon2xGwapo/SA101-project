"use client";
import { useEffect, useState, FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import Link from "next/link";

type Ticket = {
  id: number; title: string; description: string; status: string;
  category: string | null; urgency: string | null; routed_team: string | null;
  ai_confidence: number | null; ai_summary: string | null; created_at: string;
};

const urgencyBadge: Record<string, string> = {
  low: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  medium: "bg-amber-50 text-amber-700 ring-amber-600/20",
  high: "bg-orange-50 text-orange-700 ring-orange-600/20",
  critical: "bg-red-50 text-red-700 ring-red-600/20",
};

const urgencyBar: Record<string, string> = {
  low: "bg-emerald-400",
  medium: "bg-amber-400",
  high: "bg-orange-500",
  critical: "bg-red-500",
};

const statusBadge: Record<string, string> = {
  open: "bg-slate-100 text-slate-700",
  assigned: "bg-blue-50 text-blue-700",
  in_progress: "bg-violet-50 text-violet-700",
  resolved: "bg-emerald-50 text-emerald-700",
  closed: "bg-gray-100 text-gray-500",
};

const STATUSES = ["open", "assigned", "in_progress", "resolved", "closed"];

const fmtStatus = (s: string) => s.replace("_", " ");

function timeAgo(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
      <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" className="opacity-75" />
    </svg>
  );
}

function Logo() {
  return (
    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-md shadow-indigo-500/30">
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
      </svg>
    </div>
  );
}

export default function TicketsPage() {
  const [session, setSession] = useState<any>(null);
  const [role, setRole] = useState("employee");
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => { if (session) { loadRole(); loadTickets(); } }, [session]);

  async function loadRole() {
    const { data } = await supabase.from("profiles").select("role").eq("id", session.user.id).single();
    if (data) setRole(data.role);
  }

  async function loadTickets() {
    const { data } = await supabase.from("tickets").select("*").order("created_at", { ascending: false });
    setTickets(data ?? []);
  }

  async function signIn(e: FormEvent) {
    e.preventDefault();
    let { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) ({ error } = await supabase.auth.signUp({ email, password }));
    setMsg(error ? error.message : "");
  }

  async function submitTicket(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/classify`, {
        method: "POST", headers: { "Content-Type": "application/json" },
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
      setTitle(""); setDescription("");
      await loadTickets();
    } catch (err: any) { setMsg(err.message); }
    setBusy(false);
  }

  async function updateStatus(id: number, status: string) {
    await supabase.from("tickets").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    loadTickets();
  }

  const isStaff = role !== "employee";

  const counts = {
    total: tickets.length,
    open: tickets.filter(t => t.status === "open").length,
    active: tickets.filter(t => ["assigned", "in_progress"].includes(t.status)).length,
    done: tickets.filter(t => ["resolved", "closed"].includes(t.status)).length,
  };

  const visible = filter === "all" ? tickets : tickets.filter(t => t.status === filter);

  const inputCls =
    "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10";

  /* ---------- Login ---------- */
  if (!session) return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-indigo-50 to-blue-100 p-4">
      <main className="w-full max-w-sm rounded-2xl border border-white/60 bg-white/80 p-8 shadow-xl shadow-indigo-900/5 backdrop-blur">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo />
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">NexDesk AI</h1>
          <p className="mt-1 text-sm text-slate-500">Smart IT helpdesk, powered by AI</p>
        </div>
        <form onSubmit={signIn} className="space-y-3">
          <input className={inputCls} type="email" placeholder="Email address" value={email} onChange={e => setEmail(e.target.value)} />
          <input className={inputCls} type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} />
          <button className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:from-indigo-700 hover:to-blue-700 active:scale-[0.99]">
            Sign in / Sign up
          </button>
          {msg && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600 ring-1 ring-inset ring-red-600/10">{msg}</p>
          )}
        </form>
      </main>
    </div>
  );

  /* ---------- Dashboard ---------- */
  const navLink = "rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900";

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-10 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <Logo />
            <h1 className="text-lg font-bold tracking-tight text-slate-900">NexDesk AI</h1>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
              {role.replace("_", " ")}
            </span>
          </div>
          <nav className="flex flex-wrap items-center gap-1">
            <Link href="/chat" className={navLink}>AI Chat</Link>
            {["technician", "it_admin", "sys_admin"].includes(role) && (
              <Link href="/tech" className={navLink}>Technician</Link>
            )}
            {["management", "it_admin", "sys_admin"].includes(role) && (
              <Link href="/analytics" className={navLink}>Analytics</Link>
            )}
            {role === "it_admin" && (
              <Link href="/admin" className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700">
                Admin Panel
              </Link>
            )}
            <button className={navLink} onClick={() => supabase.auth.signOut()}>Sign out</button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-6 py-8">
        {/* Stats */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Total", value: counts.total, color: "text-slate-900" },
            { label: "Open", value: counts.open, color: "text-amber-600" },
            { label: "In progress", value: counts.active, color: "text-indigo-600" },
            { label: "Resolved", value: counts.done, color: "text-emerald-600" },
          ].map(s => (
            <div key={s.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{s.label}</p>
              <p className={`mt-1 text-3xl font-bold ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </section>

        {/* New ticket */}
        <form onSubmit={submitTicket} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Report an IT issue</h2>
            <p className="text-sm text-slate-500">Our AI will categorize, prioritize, and route it to the right team.</p>
          </div>
          <input required className={inputCls} placeholder="Short title" value={title} onChange={e => setTitle(e.target.value)} />
          <textarea required rows={3} className={`${inputCls} resize-none`} placeholder="e.g. My computer cannot connect to the office WiFi" value={description} onChange={e => setDescription(e.target.value)} />
          <div className="flex items-center justify-between gap-3">
            {msg ? <p className="text-sm text-red-600">{msg}</p> : <span />}
            <button
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:from-indigo-700 hover:to-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy && <Spinner />}
              {busy ? "AI is analyzing..." : "Submit ticket"}
            </button>
          </div>
        </form>

        {/* Tickets */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">{isStaff ? "All tickets" : "My tickets"}</h2>
            <div className="flex flex-wrap gap-1.5">
              {["all", ...STATUSES].map(s => (
                <button
                  key={s}
                  onClick={() => setFilter(s)}
                  className={`rounded-full px-3 py-1 text-xs font-medium capitalize transition ${
                    filter === s
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {fmtStatus(s)}
                </button>
              ))}
            </div>
          </div>

          {visible.map(t => (
            <article
              key={t.id}
              className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 pl-6 shadow-sm transition hover:shadow-md"
            >
              <span className={`absolute inset-y-0 left-0 w-1.5 ${urgencyBar[t.urgency ?? ""] ?? "bg-slate-200"}`} />

              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold text-slate-900">
                    <span className="mr-1.5 font-mono text-sm text-slate-400">#{t.id}</span>
                    {t.title}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">{timeAgo(t.created_at)}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusBadge[t.status] ?? "bg-gray-100 text-gray-600"}`}>
                  {fmtStatus(t.status)}
                </span>
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-600">{t.ai_summary ?? t.description}</p>

              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                {t.category && (
                  <span className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-600">{t.category}</span>
                )}
                {t.urgency && (
                  <span className={`rounded-md px-2 py-1 font-semibold capitalize ring-1 ring-inset ${urgencyBadge[t.urgency] ?? ""}`}>
                    {t.urgency}
                  </span>
                )}
                {t.routed_team && (
                  <span className="rounded-md bg-indigo-50 px-2 py-1 font-medium text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
                    → {t.routed_team}
                  </span>
                )}
                {t.ai_confidence != null && (
                  <span className="ml-auto flex items-center gap-2 text-slate-500">
                    AI confidence
                    <span className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                      <span
                        className="block h-full rounded-full bg-gradient-to-r from-indigo-500 to-blue-500"
                        style={{ width: `${Math.round(t.ai_confidence * 100)}%` }}
                      />
                    </span>
                    <span className="font-semibold text-slate-700">{Math.round(t.ai_confidence * 100)}%</span>
                  </span>
                )}
              </div>

              {isStaff && (
                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4">
                  <label className="text-xs font-medium text-slate-500">Update status</label>
                  <select
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm capitalize text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
                    value={t.status}
                    onChange={e => updateStatus(t.id, e.target.value)}
                  >
                    {STATUSES.map(s => <option key={s} value={s}>{fmtStatus(s)}</option>)}
                  </select>
                </div>
              )}
            </article>
          ))}

          {visible.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 py-14 text-center">
              <p className="text-sm font-medium text-slate-600">No tickets here yet</p>
              <p className="mt-1 text-xs text-slate-400">
                {filter === "all" ? "Submit your first issue above." : "Try a different status filter."}
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}