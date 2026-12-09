"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { ensureCampaignTasks } from "@/lib/campaignTasks";
import { ArrowUpRight, ListChecks } from "lucide-react";
import type { Brief, Channel } from "./CampaignPanel";

// "Next 3 months": the A and B dates coming up, for the quarterly review with every area.
type Row = { id: string; date: string; name: string; kind: string; priority: "A" | "B"; owner: string | null; brief: Brief; channels: Channel[] };
type Counts = { posts: [number, number]; emails: [number, number]; tasks: [number, number] };

const DAY = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const shift = (s: string, days: number) => iso(new Date(Date.parse(s + "T00:00:00Z") + days * DAY));
const pretty = (s: string) => new Date(s + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const BRIEF_KEYS: (keyof Brief)[] = ["objective", "message", "offer", "audience", "budget", "metric"];
const POST_DONE = ["Approved", "Scheduled", "Published"], EMAIL_DONE = ["Approved", "Scheduled", "Sent"];

// Where each step really stands, so a deadline is never read as "done".
function stepStatus(r: Row, what: string): { label: string; cls: string } {
  const ch = (r.channels || []).filter(x => x.deliverable?.trim());
  if (r.priority === "B") {
    const st = ch[0]?.status;
    return !ch.length ? { label: "Not planned", cls: "todo" } : st === "Ready" ? { label: "Ready", cls: "done" } : { label: st || "To do", cls: st === "In progress" ? "doing" : "todo" };
  }
  if (what === "Start production") {
    const n = BRIEF_KEYS.filter(k => (r.brief?.[k] || "").trim()).length;
    return n >= 6 ? { label: "Brief done", cls: "done" } : n ? { label: `Brief ${n}/6`, cls: "doing" } : { label: "No brief yet", cls: "todo" };
  }
  const ready = ch.filter(x => x.status === "Ready").length;
  return !ch.length ? { label: "No channels yet", cls: "todo" } : ready === ch.length ? { label: "All channels ready", cls: "done" } : { label: `${ready}/${ch.length} channels ready`, cls: ready ? "doing" : "todo" };
}

export default function QuarterReview({ workspaceId, userId, canEdit, onOpen, onNotice, onTasksChanged, version }: {
  workspaceId: string; userId: string; canEdit: boolean; version: number;
  onOpen: (id: string, date: string) => void; onNotice: (msg: string) => void; onTasksChanged?: () => void;
}) {
  const today = iso(new Date());
  // Through the end of the third month after this one (Dec 9 → Mar 31), plus A campaigns
  // whose production starts inside that window (e.g. an early-April date with production in February).
  const until = (() => { const d = new Date(); return iso(new Date(Date.UTC(d.getFullYear(), d.getMonth() + 4, 0))); })();
  const reach = shift(until, 42);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<Record<string, Counts>>({});
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!supabase) return;
    const { data, error } = await supabase.from("annual_plan").select("id,date,name,kind,priority,owner,brief,channels")
      .eq("workspace_id", workspaceId).in("priority", ["A", "B"]).gte("date", today).lte("date", reach).order("date");
    if (error) { onNotice("Could not load the next 3 months: " + error.message); setRows([]); return; }
    const list = ((data || []) as Row[]).filter(r => r.date <= until || (r.priority === "A" && shift(r.date, -42) <= until));
    setRows(list);
    const ids = list.map(r => r.id);
    if (!ids.length) { setCounts({}); return; }
    const [p, e, t] = await Promise.all([
      supabase.from("posts").select("campaign_id,status").in("campaign_id", ids),
      supabase.from("email_campaigns").select("campaign_id,status").in("campaign_id", ids),
      supabase.from("tasks").select("campaign_id,status").in("campaign_id", ids)
    ]);
    const c: Record<string, Counts> = {};
    ids.forEach(id => { c[id] = { posts: [0, 0], emails: [0, 0], tasks: [0, 0] }; });
    (p.data || []).forEach((x: any) => { c[x.campaign_id].posts[1]++; if (POST_DONE.includes(x.status)) c[x.campaign_id].posts[0]++; });
    (e.data || []).forEach((x: any) => { c[x.campaign_id].emails[1]++; if (EMAIL_DONE.includes(x.status)) c[x.campaign_id].emails[0]++; });
    (t.data || []).forEach((x: any) => { c[x.campaign_id].tasks[1]++; if (x.status === "Done") c[x.campaign_id].tasks[0]++; });
    setCounts(c);
  }
  useEffect(() => { load(); }, [workspaceId, version]); // eslint-disable-line react-hooks/exhaustive-deps

  async function createMissing() {
    if (!rows) return;
    setBusy(true);
    try {
      let n = 0;
      for (const r of rows) n += await ensureCampaignTasks(workspaceId, userId, r);
      onNotice(n ? `${n} task${n === 1 ? "" : "s"} added to the To-do, in the Campaigns list.` : "Every campaign here already has its tasks.");
      if (n) { onTasksChanged?.(); load(); }
    } catch (e: any) { onNotice("Could not add the tasks: " + (e?.message || e)); }
    setBusy(false);
  }

  if (rows === null) return <p className="apQuiet">Loading…</p>;
  if (!rows.length) return <p className="apQuiet apNone">No A or B dates between {pretty(today)} and {pretty(until)}.</p>;

  const missingTasks = rows.some(r => !counts[r.id] || counts[r.id].tasks[1] === 0);
  return (
    <div className="qr">
      <div className="qrIntro">
        <p className="apQuiet">From {pretty(today)} to {pretty(until)}: {(n => `${n} A campaign${n === 1 ? "" : "s"}`)(rows.filter(r => r.priority === "A").length)} and {(n => `${n} B date${n === 1 ? "" : "s"}`)(rows.filter(r => r.priority === "B").length)}. Go through them with every area: owner, brief, budget, stock and team.</p>
        {canEdit && missingTasks && <button className="apCampaign" disabled={busy} onClick={createMissing}><ListChecks size={13} /> {busy ? "Adding…" : "Add the missing tasks to the To-do"}</button>}
      </div>
      {(() => {
        // Every production, promotion and "ready by" date in the window, in order: what to plan next.
        const steps = rows.flatMap(r => (r.priority === "A"
          ? [["Start production", shift(r.date, -42)], ["Start promotion", shift(r.date, -21)]]
          : [["Content due", shift(r.date, -7)]]).map(([what, d]) => ({ what, d, r })))
          .filter(x => x.d <= until).sort((a, b) => a.d.localeCompare(b.d));
        if (!steps.length) return null;
        return <section className="qrSteps">
          <h3>What to plan, in order</h3>
          <ol>{steps.map(x => <li key={x.r.id + x.what} className={(x.d < today ? "past" : "") + " p" + x.r.priority}>
            <b>{pretty(x.d)}</b><span className="qrStepWhat">{x.what}{(() => { const st = stepStatus(x.r, x.what); return <i className={"qrStepStatus " + st.cls}>{st.label}</i>; })()}</span>
            <button type="button" onClick={() => onOpen(x.r.id, x.r.date)}>{x.r.name || "Untitled"}<small> · {x.r.priority} · {pretty(x.r.date)}</small></button>
          </li>)}</ol>
        </section>;
      })()}
      <h3 className="qrHeading">Campaigns and dates</h3>
      <ul className="qrList">{rows.map(r => {
        const c = counts[r.id];
        const filled = BRIEF_KEYS.filter(k => (r.brief?.[k] || "").trim()).length;
        const ch = (r.channels || []).filter(x => x.deliverable?.trim());
        const ready = ch.filter(x => x.status === "Ready").length;
        const lead = r.priority === "A" ? [["Production", shift(r.date, -42)], ["Promotion", shift(r.date, -21)]] : [["Content due", shift(r.date, -7)]];
        const late = lead.some(([, d]) => d < today) && (r.priority === "A" ? filled < 3 : ch.length === 0);
        return <li key={r.id} className={"qrCard kind" + r.kind + " prio" + r.priority}>
          <div className="qrWhen"><b>{pretty(r.date)}</b><span className={"qrPrio p" + r.priority}>{r.priority}</span></div>
          <div className="qrBody">
            <h4>{r.name || "Untitled"}{r.date > until && <small className="qrEarly">production starts in this window</small>}</h4>
            <p className="qrMeta">
              <span className={r.owner ? "" : "warn"}>{r.owner ? `Owner: ${r.owner}` : "No owner yet"}</span>
              {r.priority === "A" && <span className={filled >= 3 ? "" : "warn"}>Brief {filled}/6</span>}
              {ch.length > 0 && <span>{r.priority === "A" ? `Channels ${ready}/${ch.length} ready` : ch.map(x => x.channel).join(", ")}</span>}
              {c && c.posts[1] > 0 && <span>Posts {c.posts[0]}/{c.posts[1]}</span>}
              {c && c.emails[1] > 0 && <span>Emails {c.emails[0]}/{c.emails[1]}</span>}
              {c && c.tasks[1] > 0 && <span>Tasks {c.tasks[0]}/{c.tasks[1]}</span>}
            </p>
            <p className="qrLeads">{lead.map(([l, d]) => <span key={l} className={d < today ? "past" : ""}>{l} {pretty(d)}</span>)}{late && <em>Behind schedule</em>}</p>
          </div>
          <button className="apCampaign" onClick={() => onOpen(r.id, r.date)}><ArrowUpRight size={13} /> Open</button>
        </li>;
      })}</ul>
    </div>
  );
}
