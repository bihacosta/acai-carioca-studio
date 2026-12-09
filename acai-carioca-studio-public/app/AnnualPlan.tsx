"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { planPresets, type PresetGroup } from "@/lib/holidays";
import { ChevronLeft, ChevronRight, Download, Plus, Trash2, CalendarRange } from "lucide-react";

type Kind = "Holiday" | "Commercial" | "Editorial";
type Priority = "A" | "B" | "C" | null;
export type PlanRow = { id: string; date: string; name: string; kind: Kind; priority: Priority; notes: string | null };

const KINDS: Kind[] = ["Holiday", "Commercial", "Editorial"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const GROUPS: { key: PresetGroup; label: string; hint: string }[] = [
  { key: "us", label: "US holidays and marketing dates", hint: "Federal holidays, Valentine's, Mother's Day, Black Friday…" },
  { key: "seasons", label: "Start of each season", hint: "First day of spring, summer, fall and winter" },
  { key: "brazil", label: "Brazilian dates", hint: "Carnaval, Festa Junina, Brazilian Independence Day" },
  { key: "sandiego", label: "San Diego season", hint: "Comic-Con" }
];
// Campaign lead times for priority A dates
const PRODUCTION_WEEKS = 6;
const PROMOTION_WEEKS = 3;

const shift = (iso: string, days: number) => {
  const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const pretty = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const csvCell = (v: string) => /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;

export default function AnnualPlan({ workspaceId, userId, clientName, canEdit, onNotice }: {
  workspaceId: string; userId: string; clientName: string; canEdit: boolean; onNotice: (msg: string) => void;
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear());
  const [rows, setRows] = useState<PlanRow[] | null>(null);
  const [filter, setFilter] = useState<"all" | "A" | Kind>("all");
  const [groups, setGroups] = useState<PresetGroup[]>(["us", "seasons"]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!supabase) return;
    const { data, error } = await supabase.from("annual_plan").select("id,date,name,kind,priority,notes")
      .eq("workspace_id", workspaceId).gte("date", `${year}-01-01`).lte("date", `${year}-12-31`).order("date").order("created_at");
    if (error) { onNotice("Could not load the annual plan: " + error.message); setRows([]); return; }
    setRows((data || []) as PlanRow[]);
  }
  useEffect(() => { setRows(null); load(); }, [workspaceId, year]); // eslint-disable-line react-hooks/exhaustive-deps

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
      .insert({ workspace_id: workspaceId, created_by: userId, date: `${year}-${String(m + 1).padStart(2, "0")}-01`, name: "", kind: "Editorial" })
      .select("id,date,name,kind,priority,notes").single();
    if (error) { onNotice("Could not add a line: " + error.message); return; }
    setRows(cur => [...(cur || []), data as PlanRow]);
  }

  async function save(id: string, fields: Partial<PlanRow>) {
    if (!supabase) return;
    setRows(cur => (cur || []).map(r => r.id === id ? { ...r, ...fields } : r));
    const { error } = await supabase.from("annual_plan").update({ ...fields, updated_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", workspaceId);
    if (error) { onNotice("Could not save: " + error.message); load(); }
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

  return (
    <div className="annualPlan">
      <div className="todoToolbar">
        <div className="planYear">
          <button className="iconButton" aria-label="Previous year" onClick={() => setYear(y => y - 1)}><ChevronLeft size={16} /></button>
          <b>{year}</b>
          <button className="iconButton" aria-label="Next year" onClick={() => setYear(y => y + 1)}><ChevronRight size={16} /></button>
        </div>
        <div className="todoFilters">
          {(["all", "A", ...KINDS] as const).map(f => <button key={f} className={"filterChip" + (filter === f ? " selected" : "")} onClick={() => setFilter(f)}>{f !== "all" && f !== "A" && <i className={"kindDot kind" + f} />}{f === "all" ? "Everything" : f === "A" ? `Priority A (${counts.A})` : f}</button>)}
        </div>
        <div className="planActions">
          {canEdit && rows && rows.length > 0 && <button className="secondary compact" onClick={() => setPicking(p => !p)}><CalendarRange size={15} /> Standard dates</button>}
          {canEdit && <button className="secondary compact" onClick={() => addRow()}><Plus size={15} /> Add a line</button>}
          <button className="secondary compact" disabled={!rows?.length} onClick={download}><Download size={15} /> Download</button>
        </div>
      </div>

      {rows === null ? <p className="muted">Loading…</p>
        : rows.length === 0 ? <div className="empty planEmpty">
          <CalendarRange size={26} />
          <h3>Plan {year} for {clientName}</h3>
          <p>{canEdit ? "Start with the standard dates, then give each one a priority: A gets a full campaign, B a post or story, C is skipped." : "The team hasn't started this year's plan yet."}</p>
          {canEdit && picker}
        </div>
        : <>
          {picking && canEdit && picker}
          {canEdit && counts.unrated > 0 && <p className="muted planHint">{counts.unrated} {counts.unrated === 1 ? "date has" : "dates have"} no priority yet. A gets a full campaign (production starts {PRODUCTION_WEEKS} weeks before, promotion {PROMOTION_WEEKS} weeks before), B a post or story, C is skipped.</p>}
          {MONTHS.map((label, m) => {
            const list = shown.filter(r => Number(r.date.slice(5, 7)) === m + 1);
            if (!list.length && filter !== "all") return null;
            return <section className="planMonth" key={m}>
              <div className="planMonthHead"><h3>{label}</h3>{canEdit && <button className="textButton" onClick={() => addRow(m)}><Plus size={13} /> Add</button>}</div>
              {list.length === 0 ? <p className="columnEmpty">Nothing planned yet</p> :
                <div className="overviewTable planTable"><table>
                  <thead><tr><th>Date</th><th>Name</th><th>Type</th><th>Priority</th><th>Campaign notes</th>{canEdit && <th aria-label="Remove" />}</tr></thead>
                  <tbody>{list.map(r => <tr key={r.id} className={"kind" + r.kind + (r.priority ? " prio" + r.priority : "")}>
                    <td>{canEdit ? <input type="date" value={r.date} min={`${year}-01-01`} max={`${year}-12-31`} onChange={e => e.target.value && save(r.id, { date: e.target.value })} /> : pretty(r.date)}</td>
                    <td className="planName">{canEdit
                      ? <input defaultValue={r.name} placeholder="e.g. Summer menu launch" onBlur={e => e.target.value !== r.name && save(r.id, { name: e.target.value.trim() })} />
                      : <b>{r.name}</b>}
                      {r.priority === "A" && <small>Production from {pretty(shift(r.date, -7 * PRODUCTION_WEEKS))} · Promotion from {pretty(shift(r.date, -7 * PROMOTION_WEEKS))}</small>}
                    </td>
                    <td>{canEdit ? <select className={"kindTag kind" + r.kind} value={r.kind} onChange={e => save(r.id, { kind: e.target.value as Kind })}>{KINDS.map(k => <option key={k}>{k}</option>)}</select> : <span className={"kindTag kind" + r.kind}>{r.kind}</span>}</td>
                    <td>{canEdit ? <select className="prioSelect" value={r.priority || ""} onChange={e => save(r.id, { priority: (e.target.value || null) as Priority })}><option value="">—</option><option>A</option><option>B</option><option>C</option></select> : (r.priority || "—")}</td>
                    <td className="planNotes">{canEdit
                      ? <input defaultValue={r.notes || ""} placeholder="Idea, offer, channels…" onBlur={e => (e.target.value.trim() || null) !== r.notes && save(r.id, { notes: e.target.value.trim() || null })} />
                      : (r.notes || "")}</td>
                    {canEdit && <td><button className="taskDelete" aria-label={`Remove ${r.name || "this line"}`} onClick={() => remove(r.id)}><Trash2 size={15} /></button></td>}
                  </tr>)}</tbody>
                </table></div>}
            </section>;
          })}
        </>}
    </div>
  );
}
