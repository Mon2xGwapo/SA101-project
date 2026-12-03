"use client";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { supabase } from "@/lib/supabase";

const ALLOWED = ["management", "it_admin", "sys_admin"];
const hours = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 36e5;
const avg = (xs: number[]) => (xs.length ? +(xs.reduce((s, x) => s + x, 0) / xs.length).toFixed(1) : 0);
const day = (d: Date) => d.toISOString().slice(5, 10);

/* ---------- Chart styling ---------- */
const axis = {
  tick: { fontSize: 12, fill: "#64748b" },
  axisLine: false as const,
  tickLine: false as const,
};
const gridStroke = "#e2e8f0";
const tooltipStyle = {
  contentStyle: {
    borderRadius: 12,
    border: "1px solid #e2e8f0",
    boxShadow: "0 4px 12px rgb(15 23 42 / 0.08)",
    fontSize: 12,
  },
  cursor: { fill: "rgb(99 102 241 / 0.06)" },
};
const legendStyle = { fontSize: 12, color: "#475569" };

/* ---------- UI pieces ---------- */
function Logo() {
  return (
    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-md shadow-indigo-500/30">
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
      </svg>
    </div>
  );
}

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <h2 className="mb-4 text-sm font-semibold text-slate-900">{title}</h2>
    <div className="h-64">{children}</div>
  </div>
);

const SectionTitle = ({ children, badge }: { children: ReactNode; badge?: number }) => (
  <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
    {children}
    {badge != null && (
      <span className="rounded-full bg-slate-100 px-2 text-xs font-medium text-slate-500">{badge}</span>
    )}
  </h2>
);

function Meter({ label, value }: { label: string; value: number }) {
  const v = Math.min(100, Math.max(0, Number(value) || 0));
  const color = v >= 90 ? "bg-red-500" : v >= 70 ? "bg-amber-400" : "bg-emerald-500";
  const text = v >= 90 ? "text-red-600" : "text-slate-700";
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-slate-500">{label}</span>
        <span className={`font-semibold ${text}`}>{value}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}

export default function Analytics() {
  const router = useRouter();
  const [ok, setOk] = useState(false);
  const [tickets, setTickets] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [metrics, setMetrics] = useState<any[]>([]);

  async function load() {
    const [t, a, m] = await Promise.all([
      supabase.from("tickets").select("status,category,routed_team,created_at,first_response_at,resolved_at"),
      supabase.from("alerts").select("*").order("created_at", { ascending: false }).limit(200),
      supabase.from("metrics").select("host,cpu,memory,disk,created_at")
        .order("created_at", { ascending: false }).limit(500),
    ]);
    setTickets(t.data ?? []);
    setAlerts(a.data ?? []);
    setMetrics(m.data ?? []);
  }

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return router.replace("/tickets");
      const { data } = await supabase.from("profiles").select("role").eq("id", session.user.id).single();
      if (!data || !ALLOWED.includes(data.role)) return router.replace("/tickets");
      setOk(true);
      load();
      timer = setInterval(load, 30000);
    })();
    return () => clearInterval(timer);
  }, [router]);

  const d = useMemo(() => {
    const backlog = ["open", "assigned", "in_progress", "resolved", "closed"]
      .map(status => ({ status, count: tickets.filter(t => t.status === status).length }));

    const days = Array.from({ length: 14 }, (_, i) => {
      const x = new Date(); x.setDate(x.getDate() - (13 - i)); return day(x);
    });
    const volume = days.map(k => ({
      day: k,
      opened: tickets.filter(t => day(new Date(t.created_at)) === k).length,
      resolved: tickets.filter(t => t.resolved_at && day(new Date(t.resolved_at)) === k).length,
    }));

    const teams = [...new Set(tickets.map(t => t.routed_team).filter(Boolean))] as string[];
    const times = teams.map(team => {
      const ts = tickets.filter(t => t.routed_team === team);
      return {
        team,
        response_h: avg(ts.filter(t => t.first_response_at).map(t => hours(t.created_at, t.first_response_at))),
        resolution_h: avg(ts.filter(t => t.resolved_at).map(t => hours(t.created_at, t.resolved_at))),
      };
    });

    const top = (counts: Record<string, number>) =>
      Object.entries(counts).map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count).slice(0, 8);
    const cat: Record<string, number> = {};
    tickets.forEach(t => { if (t.category) cat[t.category] = (cat[t.category] ?? 0) + 1; });
    const al: Record<string, number> = {};
    alerts.forEach(a => { const k = `${a.host} · ${a.metric}`; al[k] = (al[k] ?? 0) + 1; });

    const latest: Record<string, any> = {};
    metrics.forEach(m => { if (!latest[m.host]) latest[m.host] = m; }); // newest first

    const closed = tickets.filter(t => t.resolved_at);
    return {
      backlog, volume, times,
      recurring: top(cat), recurringAlerts: top(al), hosts: Object.values(latest),
      open: tickets.filter(t => ["open", "assigned", "in_progress"].includes(t.status)).length,
      avgResolution: avg(closed.map(t => hours(t.created_at, t.resolved_at))),
    };
  }, [tickets, alerts, metrics]);

  if (!ok) return (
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

  const openAlerts = alerts.filter(a => a.status === "open");

  const hbar = (data: { name: string; count: number }[], color: string) => (
    <ResponsiveContainer>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 8 }}>
        <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" horizontal={false} />
        <XAxis type="number" allowDecimals={false} {...axis} />
        <YAxis type="category" dataKey="name" width={130} {...axis} />
        <Tooltip {...tooltipStyle} />
        <Bar dataKey="count" fill={color} radius={[0, 6, 6, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );

  const kpis = [
    { label: "Open backlog", value: d.open, accent: "text-indigo-600", bg: "bg-indigo-50",
      icon: "M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" },
    { label: "Avg resolution (hours)", value: d.avgResolution, accent: "text-emerald-600", bg: "bg-emerald-50",
      icon: "M12 6v6l4 2M22 12a10 10 0 11-20 0 10 10 0 0120 0z" },
    { label: "Open infrastructure alerts", value: openAlerts.length,
      accent: openAlerts.length > 0 ? "text-red-600" : "text-slate-900",
      bg: openAlerts.length > 0 ? "bg-red-50" : "bg-slate-100",
      icon: "M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0zM12 9v4M12 17h.01" },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <Logo />
            <h1 className="text-lg font-bold tracking-tight text-slate-900">Management Analytics</h1>
            <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20 sm:inline-flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              Live · 30s
            </span>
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

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {/* KPIs */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {kpis.map(k => (
            <div key={k.label} className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${k.bg} ${k.accent}`}>
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d={k.icon} />
                </svg>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{k.label}</p>
                <p className={`text-3xl font-bold ${k.accent}`}>{k.value}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Charts */}
        <section className="grid gap-4 md:grid-cols-2">
          <Card title="Backlog by status">
            <ResponsiveContainer>
              <BarChart data={d.backlog}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="status" {...axis} />
                <YAxis allowDecimals={false} {...axis} />
                <Tooltip {...tooltipStyle} />
                <Bar dataKey="count" fill="#4f46e5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>

          <Card title="Tickets opened vs resolved (14 days)">
            <ResponsiveContainer>
              <LineChart data={d.volume}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" {...axis} />
                <YAxis allowDecimals={false} {...axis} />
                <Tooltip {...tooltipStyle} cursor={{ stroke: "#cbd5e1" }} />
                <Legend wrapperStyle={legendStyle} iconType="circle" />
                <Line type="monotone" dataKey="opened" stroke="#f97316" strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
                <Line type="monotone" dataKey="resolved" stroke="#10b981" strokeWidth={2.5} dot={false} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </Card>

          <Card title="Response and resolution time by team (hours)">
            <ResponsiveContainer>
              <BarChart data={d.times}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="team" {...axis} />
                <YAxis {...axis} />
                <Tooltip {...tooltipStyle} />
                <Legend wrapperStyle={legendStyle} iconType="circle" />
                <Bar dataKey="response_h" name="First response" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                <Bar dataKey="resolution_h" name="Resolution" fill="#a78bfa" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>

          <Card title="Recurring issues by category">{hbar(d.recurring, "#f97316")}</Card>
          <Card title="Recurring infrastructure alerts">{hbar(d.recurringAlerts, "#ef4444")}</Card>
        </section>

        {/* Infrastructure */}
        <section className="space-y-4">
          <div>
            <SectionTitle badge={d.hosts.length}>Infrastructure</SectionTitle>
            <p className="text-sm text-slate-500">Latest reading per host.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {d.hosts.map((h: any) => (
              <div key={h.host} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold text-slate-900">{h.host}</p>
                  <span className="text-xs text-slate-400">{new Date(h.created_at).toLocaleTimeString()}</span>
                </div>
                <Meter label="CPU" value={h.cpu} />
                <Meter label="Memory" value={h.memory} />
                <Meter label="Disk" value={h.disk} />
              </div>
            ))}
            {d.hosts.length === 0 && (
              <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white/60 py-12 text-center">
                <p className="text-sm font-medium text-slate-600">No agents reporting yet</p>
                <p className="mt-1 text-xs text-slate-400">Hosts will appear here once monitoring agents check in.</p>
              </div>
            )}
          </div>

          {openAlerts.length > 0 && (
            <div className="space-y-2 pt-2">
              <SectionTitle badge={openAlerts.length}>Open alerts</SectionTitle>
              {openAlerts.map(a => (
                <div
                  key={a.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" />
                  <span className="font-semibold text-red-800">{a.host}</span>
                  <span className="rounded-md bg-white/70 px-2 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-600/20">
                    {a.metric}
                  </span>
                  <span className="text-red-700">value {a.value}</span>
                  <span className="ml-auto font-medium text-red-800">→ ticket #{a.ticket_id}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}