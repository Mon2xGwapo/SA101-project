"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

const API = process.env.NEXT_PUBLIC_API_URL;
const STAFF = ["technician", "it_admin", "sys_admin"];
const STATUSES = ["open", "assigned", "in_progress", "resolved", "closed"];

type Ticket = {
  id: number; title: string; description: string; status: string;
  urgency: string | null; routed_team: string | null; ai_summary: string | null;
  assigned_to: string | null; created_at: string;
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

const fmtStatus = (s: string) => s.replace("_", " ");

function timeAgo(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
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

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10";

const btnPrimary =
  "inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:from-indigo-700 hover:to-blue-700 active:scale-[0.98] disabled:opacity-50";

const btnGhost =
  "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50";

const btnGreen =
  "inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/25 transition hover:bg-emerald-700 active:scale-[0.98]";

export default function TechPage() {
  const router = useRouter();
  const [me, setMe] = useState<{ id: string; role: string } | null>(null);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [filter, setFilter] = useState<"mine" | "unassigned" | "all">("mine");
  const [sel, setSel] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [text, setText] = useState("");
  const [internal, setInternal] = useState(false);
  const [draft, setDraft] = useState<{ title: string; body: string; category: string } | null>(null);
  const [msg, setMsg] = useState("");

  const loadTickets = useCallback(async () => {
    const { data } = await supabase.from("tickets").select("*").order("created_at", { ascending: false });
    setTickets(data ?? []);
    setSel(s => (s ? (data ?? []).find((t: Ticket) => t.id === s.id) ?? null : s));
  }, []);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return router.replace("/tickets");
      const { data } = await supabase.from("profiles").select("id,role").eq("id", session.user.id).single();
      if (!data || !STAFF.includes(data.role)) return router.replace("/tickets");
      setMe(data);
      loadTickets();
    })();
  }, [router, loadTickets]);

  async function loadComments(id: number) {
    const { data } = await supabase.from("ticket_comments")
      .select("*, profiles(email)").eq("ticket_id", id).order("created_at");
    setComments(data ?? []);
  }

  function open(t: Ticket) {
    setSel(t); setDraft(null); setMsg("");
    loadComments(t.id);
  }

  async function patch(id: number, p: Record<string, unknown>) {
    const { error } = await supabase.from("tickets")
      .update({ ...p, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) setMsg(error.message); else loadTickets();
  }

  function assignToMe() {
    if (!sel || !me) return;
    patch(sel.id, { assigned_to: me.id, status: sel.status === "open" ? "assigned" : sel.status });
  }

  async function addComment() {
    if (!sel || !text.trim()) return;
    const { error } = await supabase.from("ticket_comments")
      .insert({ ticket_id: sel.id, body: text, is_internal: internal });
    if (error) return setMsg(error.message);
    setText("");
    loadComments(sel.id);
  }

  async function authHeader() {
    const { data } = await supabase.auth.getSession();
    return { Authorization: `Bearer ${data.session?.access_token}`, "Content-Type": "application/json" };
  }

  async function makeDraft() {
    if (!sel) return;
    setMsg("AI is drafting the article...");
    const res = await fetch(`${API}/kb/draft/${sel.id}`, { method: "POST", headers: await authHeader() });
    if (!res.ok) return setMsg(await res.text());
    setDraft(await res.json());
    setMsg("");
  }

  async function publish() {
    if (!sel || !draft) return;
    const res = await fetch(`${API}/kb`, {
      method: "POST", headers: await authHeader(),
      body: JSON.stringify({ ...draft, source_ticket_id: sel.id }),
    });
    if (!res.ok) return setMsg(await res.text());
    setDraft(null);
    setMsg("Published to the knowledge base.");
  }

  const shown = tickets.filter(t =>
    filter === "all" ? true : filter === "mine" ? t.assigned_to === me?.id : !t.assigned_to);
  const done = sel && ["resolved", "closed"].includes(sel.status);

  const counts = {
    mine: tickets.filter(t => t.assigned_to === me?.id).length,
    unassigned: tickets.filter(t => !t.assigned_to).length,
    all: tickets.length,
  };

  const msgTone = msg.startsWith("Published")
    ? "bg-emerald-50 text-emerald-700 ring-emerald-600/10"
    : msg.startsWith("AI is drafting")
      ? "bg-indigo-50 text-indigo-700 ring-indigo-600/10"
      : "bg-red-50 text-red-600 ring-red-600/10";

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <Logo />
            <h1 className="text-lg font-bold tracking-tight text-slate-900">Technician Workspace</h1>
            {me && (
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-indigo-700 ring-1 ring-inset ring-indigo-600/20">
                {me.role.replace("_", " ")}
              </span>
            )}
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

      <main className="mx-auto max-w-6xl space-y-4 px-6 py-6">
        {msg && <div className={`rounded-xl px-4 py-2.5 text-sm ring-1 ring-inset ${msgTone}`}>{msg}</div>}

        <div className="grid gap-5 md:grid-cols-3">
          {/* Ticket list */}
          <section className="space-y-3">
            <div className="flex gap-1 rounded-xl bg-slate-200/60 p-1">
              {(["mine", "unassigned", "all"] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium capitalize transition ${
                    filter === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {f}
                  <span className={`rounded-full px-1.5 text-xs ${filter === f ? "bg-indigo-50 text-indigo-700" : "bg-slate-200 text-slate-500"}`}>
                    {counts[f]}
                  </span>
                </button>
              ))}
            </div>

            <div className="space-y-2.5 md:max-h-[calc(100vh-11rem)] md:overflow-y-auto md:pr-1">
              {shown.map(t => (
                <button
                  key={t.id}
                  onClick={() => open(t)}
                  className={`relative w-full overflow-hidden rounded-2xl border bg-white p-4 pl-5 text-left shadow-sm transition hover:shadow-md ${
                    sel?.id === t.id ? "border-indigo-500 ring-4 ring-indigo-500/10" : "border-slate-200"
                  }`}
                >
                  <span className={`absolute inset-y-0 left-0 w-1.5 ${urgencyBar[t.urgency ?? ""] ?? "bg-slate-200"}`} />
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 truncate text-sm font-semibold text-slate-900">
                      <span className="mr-1.5 font-mono text-xs text-slate-400">#{t.id}</span>
                      {t.title}
                    </p>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadge[t.status] ?? "bg-gray-100 text-gray-600"}`}>
                      {fmtStatus(t.status)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {t.urgency && (
                      <span className={`rounded-md px-1.5 py-0.5 font-semibold capitalize ring-1 ring-inset ${urgencyBadge[t.urgency] ?? ""}`}>
                        {t.urgency}
                      </span>
                    )}
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                      {t.routed_team ?? "unrouted"}
                    </span>
                    <span className="ml-auto text-slate-400">{timeAgo(t.created_at)}</span>
                  </div>
                </button>
              ))}
              {shown.length === 0 && (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 py-10 text-center">
                  <p className="text-sm font-medium text-slate-600">Nothing here</p>
                  <p className="mt-1 text-xs text-slate-400">Try a different filter.</p>
                </div>
              )}
            </div>
          </section>

          {/* Detail panel */}
          <section className="md:col-span-2">
            {!sel ? (
              <div className="flex h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/60 text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500">
                  <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
                  </svg>
                </div>
                <p className="text-sm font-medium text-slate-600">Select a ticket</p>
                <p className="mt-1 text-xs text-slate-400">Pick one from the list to view details and reply.</p>
              </div>
            ) : (
              <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                {/* Ticket info */}
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-lg font-semibold text-slate-900">
                      <span className="mr-1.5 font-mono text-sm text-slate-400">#{sel.id}</span>
                      {sel.title}
                    </h2>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${statusBadge[sel.status] ?? "bg-gray-100 text-gray-600"}`}>
                      {fmtStatus(sel.status)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">Opened {timeAgo(sel.created_at)}</p>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{sel.description}</p>
                  {sel.ai_summary && (
                    <div className="mt-3 rounded-xl bg-indigo-50/70 px-4 py-3 ring-1 ring-inset ring-indigo-600/10">
                      <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">AI summary</p>
                      <p className="mt-1 text-sm text-slate-700">{sel.ai_summary}</p>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 border-y border-slate-100 py-4">
                  <label className="text-xs font-medium text-slate-500">Status</label>
                  <select
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm capitalize text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10"
                    value={sel.status}
                    onChange={e => patch(sel.id, { status: e.target.value })}
                  >
                    {STATUSES.map(s => <option key={s} value={s}>{fmtStatus(s)}</option>)}
                  </select>
                  {sel.assigned_to !== me?.id && (
                    <button onClick={assignToMe} className={btnPrimary}>Assign to me</button>
                  )}
                  {sel.assigned_to === me?.id && (
                    <button onClick={() => patch(sel.id, { assigned_to: null, status: "open" })} className={btnGhost}>
                      Unassign
                    </button>
                  )}
                  {done && (
                    <button onClick={makeDraft} className={`${btnGreen} sm:ml-auto`}>
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 19.5A2.5 2.5 0 016.5 17H20V2H6.5A2.5 2.5 0 004 4.5v15z" />
                      </svg>
                      Convert to KB article
                    </button>
                  )}
                </div>

                {/* KB draft */}
                {draft && (
                  <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">Review the AI draft before publishing</p>
                      <p className="text-xs text-slate-500">Edit anything below, then publish to the knowledge base.</p>
                    </div>
                    <input className={inputCls} value={draft.title}
                      onChange={e => setDraft({ ...draft, title: e.target.value })} />
                    <textarea rows={8} className={`${inputCls} resize-y leading-relaxed`} value={draft.body}
                      onChange={e => setDraft({ ...draft, body: e.target.value })} />
                    <div className="flex gap-2">
                      <button onClick={publish} className={btnGreen}>Publish</button>
                      <button onClick={() => setDraft(null)} className={btnGhost}>Discard</button>
                    </div>
                  </div>
                )}

                {/* Comments */}
                <div className="space-y-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    Comments
                    <span className="rounded-full bg-slate-100 px-2 text-xs font-medium text-slate-500">{comments.length}</span>
                  </h3>

                  {comments.length === 0 && <p className="text-sm text-slate-400">No comments yet.</p>}

                  {comments.map(c => (
                    <div
                      key={c.id}
                      className={`rounded-xl p-3.5 text-sm ${
                        c.is_internal
                          ? "border border-amber-200 bg-amber-50 text-slate-800"
                          : "border border-slate-200 bg-slate-50 text-slate-800"
                      }`}
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-700">{c.profiles?.email ?? "user"}</span>
                        <span>· {new Date(c.created_at).toLocaleString()}</span>
                        {c.is_internal && (
                          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                            Internal note
                          </span>
                        )}
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">{c.body}</p>
                    </div>
                  ))}

                  <div className="space-y-3 pt-1">
                    <textarea
                      rows={2}
                      className={`${inputCls} resize-none`}
                      placeholder="Write a reply or note..."
                      value={text}
                      onChange={e => setText(e.target.value)}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          checked={internal}
                          onChange={e => setInternal(e.target.checked)}
                        />
                        Internal note <span className="text-slate-400">(hidden from the employee)</span>
                      </label>
                      <button onClick={addComment} disabled={!text.trim()} className={btnPrimary}>
                        Add comment
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}