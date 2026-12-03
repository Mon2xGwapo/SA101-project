"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Profile = {
  id: string; email: string | null; full_name: string | null;
  role: string; team: string | null;
};
type Ticket = {
  id: number; title: string; status: string; urgency: string | null;
  routed_team: string | null; ai_confidence: number | null;
  assigned_to: string | null; created_at: string;
};

const ROLES = ["employee", "technician", "it_admin", "sys_admin", "management"];
const TEAMS = ["network", "hardware", "software", "accounts", "security", "general"];
const STATUSES = ["open", "assigned", "in_progress", "resolved", "closed"];

const urgencyBadge: Record<string, string> = {
  low: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  medium: "bg-amber-50 text-amber-700 ring-amber-600/20",
  high: "bg-orange-50 text-orange-700 ring-orange-600/20",
  critical: "bg-red-50 text-red-700 ring-red-600/20",
};

const roleBadge: Record<string, string> = {
  employee: "bg-slate-100 text-slate-700",
  technician: "bg-blue-50 text-blue-700",
  it_admin: "bg-indigo-50 text-indigo-700",
  sys_admin: "bg-violet-50 text-violet-700",
  management: "bg-amber-50 text-amber-700",
};

const fmt = (s: string) => s.replace("_", " ");

const selectCls =
  "rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm capitalize text-slate-700 shadow-sm transition focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400";

function Logo() {
  return (
    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-md shadow-indigo-500/30">
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
      </svg>
    </div>
  );
}

export default function AdminPage() {
  const router = useRouter();
  const [me, setMe] = useState<Profile | null>(null);
  const [checking, setChecking] = useState(true);
  const [users, setUsers] = useState<Profile[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [tab, setTab] = useState<"overview" | "users" | "tickets">("overview");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return router.replace("/tickets");
      const { data } = await supabase
        .from("profiles").select("*").eq("id", session.user.id).single();
      if (!data || data.role !== "it_admin") return router.replace("/tickets");
      setMe(data);
      setChecking(false);
      loadAll();
    })();
  }, [router]);

  async function loadAll() {
    const [u, t] = await Promise.all([
      supabase.from("profiles").select("*").order("email"),
      supabase.from("tickets").select("id,title,status,urgency,routed_team,ai_confidence,assigned_to,created_at")
        .order("created_at", { ascending: false }),
    ]);
    setUsers(u.data ?? []);
    setTickets(t.data ?? []);
  }

  function flash(text: string) {
    setMsg(text);
    setTimeout(() => setMsg(""), 3000);
  }

  async function updateUser(id: string, patch: Partial<Profile>) {
    const { error } = await supabase.from("profiles").update(patch).eq("id", id);
    if (error) return flash(error.message);
    flash("User updated");
    loadAll();
  }

  async function updateTicket(id: number, patch: Record<string, unknown>) {
    const { error } = await supabase
      .from("tickets")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return flash(error.message);
    flash("Ticket updated");
    loadAll();
  }

  if (checking) return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <div className="flex items-center gap-3 text-sm font-medium text-slate-500">
        <svg className="h-5 w-5 animate-spin text-indigo-600" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
          <path d="M4 12a8 8 0 018-8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" className="opacity-75" />
        </svg>
        Checking access...
      </div>
    </div>
  );

  const technicians = users.filter(u => u.role === "technician" || u.role === "it_admin");
  const count = (s: string) => tickets.filter(t => t.status === s).length;
  const needsReview = tickets.filter(
    t => t.status === "open" && (t.ai_confidence ?? 0) < 0.6
  ).length;

  const stats = [
    { label: "Total tickets", value: tickets.length, color: "text-slate-900", bg: "bg-slate-100",
      icon: "M15 5v2M15 11v2M15 17v2M5 5h14a2 2 0 012 2v3a2 2 0 000 4v3a2 2 0 01-2 2H5a2 2 0 01-2-2v-3a2 2 0 000-4V7a2 2 0 012-2z" },
    { label: "Open", value: count("open"), color: "text-amber-600", bg: "bg-amber-50",
      icon: "M12 8v4l3 3M21 12a9 9 0 11-18 0 9 9 0 0118 0z" },
    { label: "In progress", value: count("in_progress"), color: "text-indigo-600", bg: "bg-indigo-50",
      icon: "M13 10V3L4 14h7v7l9-11h-7z" },
    { label: "Resolved", value: count("resolved"), color: "text-emerald-600", bg: "bg-emerald-50",
      icon: "M9 12l2 2 4-4M21 12a9 9 0 11-18 0 9 9 0 0118 0z" },
    { label: "Needs review", value: needsReview, color: needsReview > 0 ? "text-red-600" : "text-slate-900",
      bg: needsReview > 0 ? "bg-red-50" : "bg-slate-100",
      icon: "M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" },
    { label: "Users", value: users.length, color: "text-blue-600", bg: "bg-blue-50",
      icon: "M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8" },
  ];

  const tabCounts = { overview: null, users: users.length, tickets: tickets.length };
  const isSuccess = msg.endsWith("updated");

  const th = "px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500";

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <Logo />
            <h1 className="text-lg font-bold tracking-tight text-slate-900">Admin Panel</h1>
            {me?.email && (
              <span className="hidden rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-600/20 sm:inline">
                {me.email}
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

      {/* Toast */}
      {msg && (
        <div className="fixed right-6 top-20 z-20">
          <div
            className={`rounded-xl px-4 py-2.5 text-sm font-medium shadow-lg ring-1 ring-inset ${
              isSuccess
                ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                : "bg-red-50 text-red-700 ring-red-600/20"
            }`}
          >
            {msg}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* Tabs */}
        <nav className="inline-flex gap-1 rounded-xl bg-slate-200/60 p-1">
          {(["overview", "users", "tickets"] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-medium capitalize transition ${
                tab === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {t}
              {tabCounts[t] != null && (
                <span className={`rounded-full px-1.5 text-xs ${tab === t ? "bg-indigo-50 text-indigo-700" : "bg-slate-200 text-slate-500"}`}>
                  {tabCounts[t]}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* Overview */}
        {tab === "overview" && (
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {stats.map(s => (
              <div key={s.label} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${s.bg} ${s.color}`}>
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d={s.icon} />
                  </svg>
                </div>
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{s.label}</p>
                  <p className={`text-3xl font-bold ${s.color}`}>{s.value}</p>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Users */}
        {tab === "users" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    <th className={th}>User</th>
                    <th className={th}>Role</th>
                    <th className={th}>Team</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map(u => (
                    <tr key={u.id} className="transition hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 text-xs font-bold text-white">
                            {(u.full_name ?? u.email ?? "?").slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-900">
                              {u.full_name ?? u.email ?? u.id}
                              {u.id === me?.id && (
                                <span className="ml-2 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-500">You</span>
                              )}
                            </p>
                            {u.full_name && <p className="truncate text-xs text-slate-400">{u.email}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className={`hidden rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize md:inline ${roleBadge[u.role] ?? "bg-gray-100 text-gray-600"}`}>
                            {fmt(u.role)}
                          </span>
                          <select
                            className={selectCls}
                            value={u.role}
                            disabled={u.id === me?.id}
                            title={u.id === me?.id ? "You can't change your own role" : ""}
                            onChange={e => updateUser(u.id, { role: e.target.value })}
                          >
                            {ROLES.map(r => <option key={r} value={r}>{fmt(r)}</option>)}
                          </select>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          className={selectCls}
                          value={u.team ?? ""}
                          onChange={e => updateUser(u.id, { team: e.target.value || null })}
                        >
                          <option value="">none</option>
                          {TEAMS.map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                  {users.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-12 text-center text-sm text-slate-400">No users found.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Tickets */}
        {tab === "tickets" && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50">
                  <tr>
                    <th className={th}>#</th>
                    <th className={th}>Title</th>
                    <th className={th}>Team</th>
                    <th className={th}>AI</th>
                    <th className={th}>Status</th>
                    <th className={th}>Assigned to</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tickets.map(t => {
                    const low = t.status === "open" && (t.ai_confidence ?? 0) < 0.6;
                    return (
                      <tr key={t.id} className="transition hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-slate-400">{t.id}</td>
                        <td className="max-w-xs px-4 py-3">
                          <p className="truncate font-medium text-slate-900">{t.title}</p>
                          {t.urgency && (
                            <span className={`mt-1 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-semibold capitalize ring-1 ring-inset ${urgencyBadge[t.urgency] ?? ""}`}>
                              {t.urgency}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            className={selectCls}
                            value={t.routed_team ?? ""}
                            onChange={e => updateTicket(t.id, { routed_team: e.target.value })}
                          >
                            <option value="">-</option>
                            {TEAMS.map(x => <option key={x} value={x}>{x}</option>)}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          {t.ai_confidence != null ? (
                            <span
                              className={`rounded-md px-2 py-1 text-xs font-semibold ring-1 ring-inset ${
                                low
                                  ? "bg-red-50 text-red-700 ring-red-600/20"
                                  : "bg-slate-50 text-slate-600 ring-slate-200"
                              }`}
                              title={low ? "Low confidence: needs review" : undefined}
                            >
                              {Math.round(t.ai_confidence * 100)}%
                            </span>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            className={selectCls}
                            value={t.status}
                            onChange={e => updateTicket(t.id, { status: e.target.value })}
                          >
                            {STATUSES.map(s => <option key={s} value={s}>{fmt(s)}</option>)}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            className={`${selectCls} normal-case`}
                            value={t.assigned_to ?? ""}
                            onChange={e => updateTicket(t.id, {
                              assigned_to: e.target.value || null,
                              ...(e.target.value && t.status === "open" ? { status: "assigned" } : {}),
                            })}
                          >
                            <option value="">Unassigned</option>
                            {technicians.map(u => (
                              <option key={u.id} value={u.id}>{u.email}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                  {tickets.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-sm text-slate-400">No tickets yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}