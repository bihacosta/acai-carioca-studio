"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { planPresets, type PresetGroup } from "@/lib/holidays";
import { ChevronLeft, ChevronRight, Download, Plus, Trash2, CalendarRange, ArrowUpRight } from "lucide-react";
import QuarterReview from "./QuarterReview";
import BudgetTab from "./BudgetTab";
import { AREAS, committed, loadBudget, money, type MonthBudget } from "@/lib/budget";
import { ensureCampaignTasks } from "@/lib/campaignTasks";
import CampaignPanel, { channelProgress, B_READY_DAYS, type Brief, type Channel, type Retro } from "./CampaignPanel";

type Kind = "Holiday" | "Commercial" | "Editorial" | "Event";
type Priority = "A" | "B" | "C" | null;
export type PlanRow = { id: string; date: string; name: string; kind: Kind; priority: Priority; notes: string | null; created_by?: string | null; owner?: string | null; brief?: Brief; channels?: Channel[]; retro?: Retro };

const KINDS: Kind[] = ["Holiday", "Commercial", "Editorial", "Event"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const GROUPS: { key: PresetGroup; label: string; hint: string }[] = [
  { key: "us", label: "US holidays and marketing dates", hint: "Federal holidays, Valentine's, Mother's Day, Black Friday…" },
  { key: "seasons", label: "Start of each season", hint: "First day of spring, summer, fall and winter" },
  { key: "brazil", label: "Brazilian dates", hint: "Carnaval, Festa Junina, Brazilian Independence Day" },
  { key: "sandiego", label: "San Diego season", hint: "Comic-Con" }
];
// Campaign lead times for priority A dates
export const PRODUCTION_WEEKS = 6;
export const PROMOTION_WEEKS = 3;

export const shift = (iso: string, days: number) => {
  const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const pretty = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const csvCell = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;

export default function AnnualPlan({ workspaceId, userId, clientName, canEdit, eventsMode = false, budgetAccess = "none", onNotice, onTasksChanged }: {
  workspaceId: string; userId: string; clientName: string; canEdit: boolean; eventsMode?: boolean; budgetAccess?: "edit" | "view" | "none"; onNotice: (msg: string) => void; onTasksChanged?: () => void;
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear());
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [filter, setFilter] = useState<"all" | "A" | Kind | "next" | "budget">("all");
  const [budget, setBudget] = useState<Record<string, MonthBudget>>({});
  const [version, setVersion] = useState(0);
  const [groups, setGroups] = useState<PresetGroup[]>(["us", "seasons"]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  // Events people add dates and change only the ones they created; the marketing team changes everything.
  const canAdd = canEdit || eventsMode;
  const ce = (r: PlanRow) => canEdit || (eventsMode && r.created_by === userId);

  async function load() {
    if (!supabase) return;
    const { data, error } = await supabase.from("annual_plan").select("id,date,name,kind,priority,notes,created_by,owner,brief,channels,retro")
      .eq("workspace_id", workspaceId).gte("date", `${year}-01-01`).lte("date", `${year}-12-31`).order("date").order("created_at");
    if (error) { onNotice("Could not load the annual plan: " + error.message); setRows([]); return; }
    setRows((data || []) as PlanRow[]);
  }
  useEffect(() => { setRows(null); load(); }, [workspaceId, year]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (budgetAccess === "none") return;
    loadBudget(workspaceId, year).then(setBudget).catch(e => onNotice("Could not load the budget: " + (e?.message || e)));
  }, [workspaceId, year, budgetAccess]); // eslint-disable-line react-hooks/exhaustive-deps
  const spent = useMemo(() => committed(rows || []), [rows]);

  async function addPresets() {
    if (!supabase || !rows) return;
    const have = new Set(rows.map(r => `${r.date}|${r.name.toLowerCase()}`));
    const fresh = planPresets(year, groups).filter(p => !have.has(`${p.date}|${p.name.toLowerCase()}`));
    if (!fresh.length) { onNotice("Those dates are already in the plan."); setPicking(false); return; }
    setBusy(true);
    const { error } = await supabase.from("annual_plan").insert(fresh.map(p => ({ workspace_id: workspaceId, created_by: userId, date: p.date, name: p.name, kind: p.kind })));
    setBusy(false);
    if (error) { onNotice("Could not add the dates: " + error.message); return; }
    setPicking(false);
    onNotice(`${fresh.length} dates added to ${year}.`);
    load();
  }

  async function addRow(month?: number) {
    if (!supabase) return;
    const m = month ?? (year === now.getFullYear() ? now.getMonth() : 0);
    const { data, error } = await supabase.from("annual_plan")
      .insert({ workspace_id: workspaceId, created_by: userId, date: `${year}-${String(m + 1).padStart(2, "0")}-01`, name: "", kind: eventsMode ? "Event" : "Editorial" })
      .select("id,date,name,kind,priority,notes,created_by,owner,brief,channels,retro").single();
    if (error) { onNotice("Could not add a line: " + error.message); return; }
    setRows(cur => [...(cur || []), data as PlanRow]);
  }

  async function save(id: string, fields: Partial<PlanRow>) {
    if (!supabase) return;
    const before = (rows || []).find(r => r.id === id);
    setRows(cur => (cur || []).map(r => r.id === id ? { ...r, ...fields } : r));
    const { error } = await supabase.from("annual_plan").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", workspaceId);
    if (error) { onNotice("Could not save: " + error.message); load(); return; }
    // A date that becomes A or B gets its campaign tasks in the To-do.
    if (canEdit && before && "priority" in fields && (fields.priority === "A" || fields.priority === "B") && fields.priority !== before.priority) {
      try {
        const n = await ensureCampaignTasks(workspaceId, userId, { ...before, ...fields });
        if (n) { onNotice(`${n} task${n === 1 ? "" : "s"} added to the To-do for ${before.name || "this date"}.`); onTasksChanged?.(); }
      } catch (e: any) { onNotice("Priority saved, but the To-do tasks could not be added: " + (e?.message || e)); }
    }
    setVersion(v => v + 1);
  }

  async function remove(id: string) {
    if (!supabase) return;
    setRows(cur => (cur || []).filter(r => r.id !== id));
    const { error } = await supabase.from("annual_plan").delete().eq("id", id).eq("workspace_id", workspaceId);
    if (error) { onNotice("Could not remove: " + error.message); load(); }
  }

  function download() {
    const head = ["Date", "Name", "Type", "Priority", "Production starts", "Promotion starts", "Notes"];
    const lines = (rows || []).slice().sort((a, b) => a.date.localeCompare(b.date)).map(r => [
      r.date, r.name, r.kind, r.priority || "",
      r.priority === "A" ? shift(r.date, -7 * PRODUCTION_WEEKS) : "", r.priority === "A" ? shift(r.date, -7 * PROMOTION_WEEKS) : "",
      r.notes || ""
    ].map(csvCell).join(","));
    const blob = new Blob(["﻿" + [head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${clientName.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "Client"} Annual Plan ${year}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const shown = useMemo(() => (rows || []).filter(r => filter === "all" ? true : filter === "A" ? r.priority === "A" : r.kind === filter)
    .sort((a, b) => a.date.localeCompare(b.date)), [rows, filter]);
  const counts = { A: (rows || []).filter(r => r.priority === "A").length, unrated: (rows || []).filter(r => !r.priority && r.kind !== "Editorial").length };

  const picker = <div className="planPicker">
    {GROUPS.map(g => <label key={g.key} className="planGroup">
      <input type="checkbox" checked={groups.includes(g.key)} onChange={e => setGroups(cur => e.target.checked ? [...cur, g.key] : cur.filter(x => x !== g.key))} />
      <span><b>{g.label}</b><small>{g.hint}</small></span>
    </label>)}
    <div className="planPickerActions">
      {rows && rows.length > 0 && <button className="secondary" onClick={() => setPicking(false)}>Cancel</button>}
      <button className="primary" disabled={busy || !groups.length} onClick={addPresets}>{busy ? "Adding…" : `Add these dates to ${year}`}</button>
    </div>
  </div>;

  const weekday = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  const openPicker = (e: React.MouseEvent<HTMLInputElement>) => { try { e.currentTarget.showPicker?.(); } catch { /* older browsers open it on their own */ } };

  return (
    <div className="annualPlan">
      <header className="apHead">
        <div className="apYear">
          <button aria-label="Previous year" onClick={() => setYear(y => y - 1)}><ChevronLeft size={18} /></button>
          <h2>{year}</h2>
          <button aria-label="Next year" onClick={() => setYear(y => y + 1)}><ChevronRight size={18} /></button>
        </div>
        <nav className="apFilters" aria-label="Show">
          {(["all", "A", ...KINDS] as const).map(f => <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
            {f !== "all" && f !== "A" && <i className={"kindDot kind" + f} />}{f === "all" ? "Everything" : f === "A" ? <>Priority A<sup>{counts.A}</sup></> : f}
          </button>)}
          <button className={"apNext" + (filter === "next" ? " on" : "")} onClick={() => setFilter("next")}>Next 3 months</button>
          {budgetAccess !== "none" && <button className={"apNext apBudgetTab" + (filter === "budget" ? " on" : "")} onClick={() => setFilter("budget")}>Budget</button>}
        </nav>
        <div className="apActions">
          {canEdit && rows && rows.length > 0 && <button onClick={() => setPicking(p => !p)}><CalendarRange size={14} /> Standard dates</button>}
          {canAdd && <button onClick={() => addRow()}><Plus size={14} /> {eventsMode ? "Add an event" : "Add a date"}</button>}
          <button disabled={!rows?.length} onClick={download}><Download size={14} /> Download</button>
        </div>
      </header>

      {filter === "budget" ? <BudgetTab workspaceId={workspaceId} userId={userId} year={year} canEdit={budgetAccess === "edit"} budget={budget} spent={spent} onChanged={setBudget} onNotice={onNotice} />
      : filter === "next" ? <QuarterReview workspaceId={workspaceId} userId={userId} canEdit={canEdit} version={version} onNotice={onNotice} onTasksChanged={onTasksChanged}
          onOpen={(id, date) => { const y = Number(date.slice(0, 4)); if (y !== year) setYear(y); setOpenId(id); }} />
      : rows === null ? <p className="apQuiet">Loading…</p>
        : rows.length === 0 ? <div className="apEmpty">
          <p className="apEyebrow">{clientName}</p>
          <h3>Plan <i>{year}</i></h3>
          <p>{canEdit ? "Start with the standard dates, then give each one a priority: A gets a full campaign, B a post or story, C is skipped." : "The team hasn't started this year's plan yet."}</p>
          {canEdit && picker}
        </div>
        : <>
          {picking && canEdit && picker}
          {canEdit && counts.unrated > 0 && <p className="apQuiet apHint">{counts.unrated} {counts.unrated === 1 ? "date has" : "dates have"} no priority yet. <b>A</b> gets a full campaign, with production {PRODUCTION_WEEKS} weeks before and promotion {PROMOTION_WEEKS} weeks before. <b>B</b> gets a post or story. <b>C</b> is skipped.</p>}
          {MONTHS.map((label, m) => {
            const list = shown.filter(r => Number(r.date.slice(5, 7)) === m + 1);
            if (!list.length && filter !== "all") return null;
            return <section className="apMonth" key={m}>
              <div className="apMonthHead">
                <span className="apMonthNo">{String(m + 1).padStart(2, "0")}</span>
                <h3>{label}</h3>
                <span className="apCount">{list.length ? plural(list.length) : ""}</span>
                {budgetAccess !== "none" && (() => {
                  const mk = `${year}-${String(m + 1).padStart(2, "0")}-01`; const b = budget[mk];
                  if (!b || !b.total) return null;
                  const used = AREAS.reduce((s, a) => s + (spent[mk]?.[a.key] || 0), 0);
                  const over = AREAS.filter(a => (spent[mk]?.[a.key] || 0) > (Number(b.split[a.key]) || 0));
                  const assigned = AREAS.reduce((s, a) => s + (Number(b.split[a.key]) || 0), 0);
                  return <button type="button" className="apBudget" onClick={() => setFilter("budget")} title={AREAS.map(a => `${a.label}: ${money(Number(b.split[a.key]) || 0)}`).join("\n")}>
                    <span className="apBudgetBar">{AREAS.map(a => { const v = Number(b.split[a.key]) || 0; return v ? <i key={a.key} style={{ background: a.color, flexGrow: v }} /> : null; })}{b.total > assigned && <i className="free" style={{ flexGrow: b.total - assigned }} />}</span>
                    <span className="apBudgetText">{money(b.total)}{used > 0 && <> · {money(used)} committed</>}</span>
                    {over.length > 0 && <span className="apBudgetOver">Over in {over.map(a => a.label).join(", ")}</span>}
                  </button>;
                })()}
                {canAdd && <button className="apAdd" onClick={() => addRow(m)} aria-label={`Add a date in ${label}`}><Plus size={15} /></button>}
              </div>
              {list.length === 0 ? <p className="apQuiet apNone">Nothing planned yet.</p> :
                <ul className="apList">{list.map(r => <li key={r.id} className={"apRow kind" + r.kind + (r.priority ? " prio" + r.priority : "")}>
                  <div className="apDate">
                    <b>{Number(r.date.slice(8, 10))}</b><small>{weekday(r.date)}</small>
                    {ce(r) && <input type="date" aria-label="Change date" value={r.date} min={`${year}-01-01`} max={`${year}-12-31`} onClick={openPicker} onChange={e => e.target.value && save(r.id, { date: e.target.value })} />}
                  </div>
                  <div className="apMain">
                    {ce(r)
                      ? <input className="apName" defaultValue={r.name} placeholder="Name this date" onBlur={e => e.target.value !== r.name && save(r.id, { name: e.target.value.trim() })} />
                      : <p className="apName">{r.name}</p>}
                    {ce(r)
                      ? <textarea className="apNotes" rows={1} defaultValue={r.notes || ""} placeholder="Add a note: idea, offer, channels" onBlur={e => (e.target.value.trim() || null) !== r.notes && save(r.id, { notes: e.target.value.trim() || null })} />
                      : r.notes && <p className="apNotes">{r.notes}</p>}
                    {r.priority === "A" && <p className="apLead">Production from {pretty(shift(r.date, -7 * PRODUCTION_WEEKS))} <span>·</span> Promotion from {pretty(shift(r.date, -7 * PROMOTION_WEEKS))}</p>}
                    {r.priority === "A" && (() => { const pg = channelProgress(r.channels); return <button type="button" className="apCampaign" onClick={() => setOpenId(r.id)}>
                      <ArrowUpRight size={13} /> Campaign{r.owner ? <> <span>·</span> {r.owner}</> : <> <span>·</span> <i>no owner yet</i></>}{pg.total > 0 && <> <span>·</span> {pg.ready}/{pg.total} channels ready</>}{r.brief && Object.keys(r.brief).length === 0 && <> <span>·</span> <i>brief to write</i></>}
                    </button>; })()}
                    {r.priority === "B" && <button type="button" className="apCampaign apPlanB" onClick={() => setOpenId(r.id)}>
                      <ArrowUpRight size={13} /> Plan <span>·</span> content due {pretty(shift(r.date, -B_READY_DAYS))}{r.owner && <> <span>·</span> {r.owner}</>}{(r.channels || []).length > 0 && <> <span>·</span> {(r.channels || [])[0].status}</>}
                    </button>}
                  </div>
                  <div className="apType">
                    <i className={"kindDot kind" + r.kind} />
                    {ce(r) ? <select aria-label="Type" value={r.kind} onChange={e => save(r.id, { kind: e.target.value as Kind })}>{KINDS.map(k => <option key={k}>{k}</option>)}</select> : <span>{r.kind}</span>}
                  </div>
                  <div className={"apPrio" + (r.priority ? " has" + r.priority : "")}>
                    {ce(r) ? <select aria-label="Priority" value={r.priority || ""} onChange={e => save(r.id, { priority: (e.target.value || null) as Priority })}><option value="">–</option><option>A</option><option>B</option><option>C</option></select> : <span>{r.priority || "–"}</span>}
                  </div>
                  {ce(r) && <button className="apRemove" aria-label={`Remove ${r.name || "this date"}`} onClick={() => remove(r.id)}><Trash2 size={14} /></button>}
                </li>)}</ul>}
            </section>;
          })}
        </>}
      {openId && (() => { const r = (rows || []).find(x => x.id === openId); if (!r) return null; return <CampaignPanel
        campaign={{ id: r.id, workspaceId, date: r.date, name: r.name, kind: r.kind, owner: r.owner || null, brief: r.brief || {}, channels: r.channels || [], retro: r.retro || {} }}
        level={r.priority === "B" ? "B" : "A"}
        productionFrom={r.priority === "B" ? shift(r.date, -B_READY_DAYS) : shift(r.date, -7 * PRODUCTION_WEEKS)} promotionFrom={r.priority === "B" ? r.date : shift(r.date, -7 * PROMOTION_WEEKS)} canEdit={ce(r)}
        onClose={() => setOpenId(null)}
        onSave={async fields => {
          if (!supabase) return false;
          const { error } = await supabase.from("annual_plan").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", r.id).eq("workspace_id", workspaceId);
          if (error) { onNotice("Could not save the campaign: " + error.message); return false; }
          setRows(cur => (cur || []).map(x => x.id === r.id ? { ...x, ...fields } : x));
          onNotice(`${r.priority === "B" ? "Plan" : "Campaign"} saved: ${r.name}`);
          setVersion(v => v + 1);
          return true;
        }} />; })()}
    </div>
  );
}

const plural = (n: number) => `${n} ${n === 1 ? "date" : "dates"}`;
