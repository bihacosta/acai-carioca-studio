"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Check, ChevronLeft, ChevronRight, Clock, Pencil, Plus, Sparkles, Trash2, Users, Video, X } from "lucide-react";
import { FREQUENCIES, ORDINALS, SUGGESTED, WEEKDAYS, addDaysIso, describe, mondayOf, nextOccurrence, occursOn, prettyDuration, prettyTime, todayIso, type Frequency, type Routine } from "@/lib/routines";

// Marketing ops: the fixed side of marketing — recurring meetings and routine tasks — and the week they add up to.
type Form = {
  kind: "meeting" | "task"; title: string; notes: string; frequency: Frequency; weekday: number;
  monthMode: "day" | "week"; month_day: number; month_week: number; start_date: string;
  time_of_day: string; duration_min: string; people: string; link: string;
};
const blank = (kind: "meeting" | "task"): Form => ({
  kind, title: "", notes: "", frequency: "weekly", weekday: 1, monthMode: "day", month_day: 1, month_week: 1,
  start_date: todayIso(), time_of_day: kind === "meeting" ? "10:00" : "", duration_min: kind === "meeting" ? "45" : "", people: "", link: ""
});
const shortDay = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const quarterStart = () => { const t = todayIso(); const m = Math.floor((Number(t.slice(5, 7)) - 1) / 3) * 3 + 1; return `${t.slice(0, 4)}-${String(m).padStart(2, "0")}-01`; };
const safeLink = (u: string | null) => u && /^https?:\/\//i.test(u) ? u : null;

export default function MarketingOps({ workspaceId, userId, canEdit, onNotice }: {
  workspaceId: string; userId: string; canEdit: boolean; onNotice: (msg: string) => void;
}) {
  const [rows, setRows] = useState<Routine[] | null>(null);
  const [tab, setTab] = useState<"week" | "meetings" | "tasks">("week");
  const [week, setWeek] = useState(mondayOf(todayIso()));
  const [form, setForm] = useState<Form | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = todayIso();

  async function load() {
    if (!supabase) return;
    const { data, error } = await supabase.from("marketing_routines").select("*").eq("workspace_id", workspaceId).order("sort_order").order("created_at");
    if (error) { onNotice("Could not load marketing ops: " + error.message); setRows([]); return; }
    setRows(((data || []) as Routine[]).map(r => ({ ...r, done: Array.isArray(r.done) ? r.done : [] })));
  }
  useEffect(() => { setRows(null); load(); }, [workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDaysIso(week, i)), [week]);
  const meetings = (rows || []).filter(r => r.kind === "meeting");
  const tasks = (rows || []).filter(r => r.kind === "task");
  const weekItems = days.map(d => ({ day: d, items: (rows || []).filter(r => occursOn(r, d)).sort((a, b) => (a.kind === b.kind ? (a.time_of_day || "99").localeCompare(b.time_of_day || "99") : a.kind === "meeting" ? -1 : 1)) }));
  const weekTasks = weekItems.flatMap(w => w.items.filter(r => r.kind === "task").map(r => ({ r, day: w.day })));
  const weekDone = weekTasks.filter(x => x.r.done.includes(x.day)).length;
  const weekMeetings = weekItems.reduce((s, w) => s + w.items.filter(r => r.kind === "meeting").length, 0);

  async function toggleDone(r: Routine, day: string) {
    if (!supabase || !canEdit) return;
    const done = r.done.includes(day) ? r.done.filter(x => x !== day) : [...r.done, day].sort().slice(-200);
    setRows(rs => (rs || []).map(x => x.id === r.id ? { ...x, done } : x));
    const { error } = await supabase.from("marketing_routines").update({ done, updated_at: new Date().toISOString() }).eq("id", r.id);
    if (error) { onNotice("Could not save: " + error.message); load(); }
  }

  function openNew(kind: "meeting" | "task") { setEditId(null); setForm(blank(kind)); }
  function openEdit(r: Routine) {
    setEditId(r.id);
    setForm({
      kind: r.kind, title: r.title, notes: r.notes || "", frequency: r.frequency, weekday: r.weekday ?? 1,
      monthMode: r.month_week ? "week" : "day", month_day: r.month_day ?? 1, month_week: r.month_week ?? 1, start_date: r.start_date,
      time_of_day: r.time_of_day || "", duration_min: r.duration_min ? String(r.duration_min) : "", people: r.people || "", link: r.link || ""
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !form) return;
    const monthly = form.frequency === "monthly" || form.frequency === "quarterly";
    const usesWeekday = form.frequency === "weekly" || form.frequency === "biweekly" || (monthly && form.monthMode === "week");
    const dur = Number(form.duration_min);
    const row = {
      kind: form.kind, title: form.title.trim(), notes: form.notes.trim() || null, frequency: form.frequency,
      weekday: usesWeekday ? form.weekday : null,
      month_day: monthly && form.monthMode === "day" ? form.month_day : null,
      month_week: monthly && form.monthMode === "week" ? form.month_week : null,
      start_date: form.start_date || today, time_of_day: form.time_of_day || null,
      duration_min: form.kind === "meeting" && dur >= 5 ? Math.min(600, Math.round(dur)) : null,
      people: form.people.trim() || null, link: form.kind === "meeting" ? (form.link.trim() || null) : null,
      updated_at: new Date().toISOString()
    };
    if (!row.title) return;
    setBusy(true);
    const { error } = editId
      ? await supabase.from("marketing_routines").update(row).eq("id", editId)
      : await supabase.from("marketing_routines").insert({ ...row, workspace_id: workspaceId, created_by: userId, sort_order: (rows || []).length });
    setBusy(false);
    if (error) { onNotice("Could not save: " + error.message); return; }
    onNotice(editId ? "Saved." : form.kind === "meeting" ? "Meeting added." : "Fixed task added.");
    setForm(null); setEditId(null); load();
  }

  async function remove(r: Routine) {
    if (!supabase || !window.confirm(`Remove "${r.title}"? This can't be undone.`)) return;
    const { error } = await supabase.from("marketing_routines").delete().eq("id", r.id);
    if (error) { onNotice("Could not remove: " + error.message); return; }
    setForm(null); setEditId(null); load();
  }

  async function addSuggested() {
    if (!supabase) return;
    const have = new Set((rows || []).map(r => r.title.toLowerCase()));
    const fresh = SUGGESTED.filter(s => !have.has((s.title || "").toLowerCase()));
    if (!fresh.length) { onNotice("Those are already here."); return; }
    setBusy(true);
    const { error } = await supabase.from("marketing_routines").insert(fresh.map((s, i) => ({
      ...s, workspace_id: workspaceId, created_by: userId, sort_order: (rows || []).length + i,
      start_date: s.frequency === "quarterly" ? quarterStart() : s.frequency === "biweekly" ? mondayOf(today) : today
    })));
    setBusy(false);
    if (error) { onNotice("Could not add: " + error.message); return; }
    onNotice(`${fresh.length} suggestions added. Edit or remove anything that doesn't fit.`);
    load();
  }

  const card = (r: Routine) => {
    const next = nextOccurrence(r, today); const link = safeLink(r.link);
    return <li key={r.id} className={"moCard" + (r.kind === "meeting" ? " meeting" : "")}>
      <div className="moCardMain">
        <b>{r.title}</b>
        <p className="moRule">{describe(r)}{r.time_of_day && <> · {prettyTime(r.time_of_day)}</>}{r.duration_min ? <> · {prettyDuration(r.duration_min)}</> : null}</p>
        {r.notes && <p className="moNotes">{r.notes}</p>}
        <div className="moMeta">
          {next && <span>Next: {next === today ? "today" : shortDay(next)}</span>}
          {r.people && <span><Users size={12} /> {r.people}</span>}
          {link && <a href={link} target="_blank" rel="noopener noreferrer"><Video size={12} /> Join link</a>}
        </div>
      </div>
      {canEdit && <div className="moCardActions">
        <button className="iconButton" aria-label={`Edit ${r.title}`} onClick={() => openEdit(r)}><Pencil size={15} /></button>
        <button className="iconButton" aria-label={`Remove ${r.title}`} onClick={() => remove(r)}><Trash2 size={15} /></button>
      </div>}
    </li>;
  };

  if (!rows) return <p className="apQuiet">Loading…</p>;
  const monthly = form && (form.frequency === "monthly" || form.frequency === "quarterly");

  return (
    <div className="mo">
      <div className="moHead">
        <div className="moTabs" role="tablist" aria-label="Marketing ops">
          {([["week", "This week"], ["meetings", `Meetings (${meetings.length})`], ["tasks", `Fixed tasks (${tasks.length})`]] as const).map(([k, l]) =>
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}
        </div>
        {canEdit && <div className="moAdd">
          <button className="secondary compact" onClick={() => openNew("meeting")}><Plus size={15} /> Meeting</button>
          <button className="primary compact" onClick={() => openNew("task")}><Plus size={15} /> Fixed task</button>
        </div>}
      </div>

      {rows.length === 0 && <div className="empty moEmpty">
        <Clock size={28} />
        <h3>Your marketing routine, in one place.</h3>
        <p>Add the meetings that repeat every week or month and the tasks that always need doing. They show up here, week by week.</p>
        {canEdit && <div className="moEmptyActions">
          <button className="primary" disabled={busy} onClick={addSuggested}><Sparkles size={16} /> Start with suggestions</button>
          <button className="secondary" onClick={() => openNew("meeting")}><Plus size={16} /> Add a meeting</button>
        </div>}
      </div>}

      {rows.length > 0 && tab === "week" && <section aria-label="This week">
        <div className="moWeekBar">
          <div className="moWeekNav">
            <button className="iconButton" aria-label="Previous week" onClick={() => setWeek(addDaysIso(week, -7))}><ChevronLeft size={17} /></button>
            <h3>{shortDay(days[0]).replace(/^\w+, /, "")} – {shortDay(days[6]).replace(/^\w+, /, "")}</h3>
            <button className="iconButton" aria-label="Next week" onClick={() => setWeek(addDaysIso(week, 7))}><ChevronRight size={17} /></button>
            {week !== mondayOf(today) && <button className="textButton" onClick={() => setWeek(mondayOf(today))}>This week</button>}
          </div>
          <div className="stats moStats"><div><b>{weekMeetings}</b><small>meetings</small></div><div><b>{weekDone}/{weekTasks.length}</b><small>tasks done</small></div></div>
        </div>
        <ol className="moDays">
          {weekItems.map(({ day, items }) => <li key={day} className={"moDay" + (day === today ? " today" : "") + (day < today ? " past" : "")}>
            <div className="moDayHead"><small>{new Date(day + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}</small><b>{Number(day.slice(8))}</b></div>
            {items.length === 0 ? <p className="moNothing">—</p> : <ul>
              {items.map(r => r.kind === "meeting"
                ? <li key={r.id} className="moItem meeting">
                  <span className="moTime">{prettyTime(r.time_of_day) || "Meeting"}</span>
                  <span className="moItemText"><b>{r.title}</b>{(r.duration_min || r.people) && <small>{[prettyDuration(r.duration_min), r.people].filter(Boolean).join(" · ")}</small>}</span>
                  {safeLink(r.link) && <a className="moJoin" href={safeLink(r.link)!} target="_blank" rel="noopener noreferrer"><Video size={13} /> Join</a>}
                </li>
                : <li key={r.id} className={"moItem" + (r.done.includes(day) ? " done" : "")}>
                  <button className={"taskCheck" + (r.done.includes(day) ? " checked" : "")} disabled={!canEdit} aria-label={r.done.includes(day) ? "Mark as not done" : "Mark as done"} onClick={() => toggleDone(r, day)}><Check size={14} /></button>
                  <span className="moItemText"><b>{r.title}</b>{r.people && <small>{r.people}</small>}</span>
                </li>)}
            </ul>}
          </li>)}
        </ol>
      </section>}

      {rows.length > 0 && tab === "meetings" && (meetings.length ? <ul className="moList">{meetings.map(card)}</ul>
        : <p className="apQuiet">No recurring meetings yet.{canEdit && <> <button className="textButton" onClick={() => openNew("meeting")}>Add one</button></>}</p>)}

      {rows.length > 0 && tab === "tasks" && (tasks.length ? FREQUENCIES.map(f => {
        const group = tasks.filter(t => t.frequency === f.key);
        return group.length ? <section key={f.key} className="moGroup"><h3>{f.label}</h3><ul className="moList">{group.map(card)}</ul></section> : null;
      }) : <p className="apQuiet">No fixed tasks yet.{canEdit && <> <button className="textButton" onClick={() => openNew("task")}>Add one</button></>}</p>)}

      {rows.length > 0 && canEdit && tab !== "week" && rows.length < 4 && <button className="textButton moSuggest" disabled={busy} onClick={addSuggested}><Sparkles size={14} /> Add suggested meetings and tasks</button>}
      {!canEdit && rows.length > 0 && <p className="apQuiet">Only owners, admins and editors can change the routine.</p>}

      {form && <div className="modalBackdrop" onMouseDown={e => { if (e.target === e.currentTarget) setForm(null); }}>
        <form className="modal taskModal moModal" onSubmit={save}>
          <div className="modalHead"><div><p className="eyebrow">Marketing ops</p><h2>{editId ? "Edit" : "Add"} {form.kind === "meeting" ? "recurring meeting" : "fixed task"}</h2></div><button type="button" className="iconButton" onClick={() => setForm(null)}><X size={18} /></button></div>
          {!editId && <div className="segmented moKind" role="tablist">
            <button type="button" className={form.kind === "meeting" ? "on" : ""} onClick={() => setForm({ ...blank("meeting"), title: form.title, notes: form.notes, people: form.people })}>Meeting</button>
            <button type="button" className={form.kind === "task" ? "on" : ""} onClick={() => setForm({ ...blank("task"), title: form.title, notes: form.notes, people: form.people })}>Fixed task</button>
          </div>}
          <label>{form.kind === "meeting" ? "Meeting" : "Task"}<input required autoFocus={!editId} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder={form.kind === "meeting" ? "Ex: Weekly marketing meeting" : "Ex: Schedule next week's posts"} /></label>
          <div className="formGrid">
            <label>How often<select value={form.frequency} onChange={e => setForm({ ...form, frequency: e.target.value as Frequency })}>
              {FREQUENCIES.filter(f => form.kind === "task" || f.key !== "daily").map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select></label>
            {(form.frequency === "weekly" || form.frequency === "biweekly") && <label>Day<select value={form.weekday} onChange={e => setForm({ ...form, weekday: Number(e.target.value) })}>{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>}
            {monthly && <label>Which day<select value={form.monthMode} onChange={e => setForm({ ...form, monthMode: e.target.value as Form["monthMode"] })}><option value="day">A date (ex: the 5th)</option><option value="week">A weekday (ex: first Monday)</option></select></label>}
            {monthly && form.monthMode === "day" && <label>Day of the month<input type="number" min={1} max={31} value={form.month_day} onChange={e => setForm({ ...form, month_day: Math.max(1, Math.min(31, Number(e.target.value) || 1)) })} /></label>}
            {monthly && form.monthMode === "week" && <label>Week<select value={form.month_week} onChange={e => setForm({ ...form, month_week: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{ORDINALS[n][0].toUpperCase() + ORDINALS[n].slice(1)}</option>)}</select></label>}
            {monthly && form.monthMode === "week" && <label>Weekday<select value={form.weekday} onChange={e => setForm({ ...form, weekday: Number(e.target.value) })}>{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>}
            {(form.frequency === "biweekly" || form.frequency === "quarterly" || editId) && <label>{form.frequency === "biweekly" ? "First one on (week of)" : form.frequency === "quarterly" ? "Starting month" : "Starting"}<input type="date" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} /></label>}
            <label>Time{form.kind === "task" && " (optional)"}<input type="time" value={form.time_of_day} onChange={e => setForm({ ...form, time_of_day: e.target.value })} /></label>
            {form.kind === "meeting" && <label>Length (minutes)<input type="number" min={5} max={600} step={5} value={form.duration_min} onChange={e => setForm({ ...form, duration_min: e.target.value })} /></label>}
            <label>{form.kind === "meeting" ? "Who joins" : "Who does it"}<input value={form.people} onChange={e => setForm({ ...form, people: e.target.value })} placeholder={form.kind === "meeting" ? "Ex: Bianca, Ivan" : "Name (optional)"} /></label>
            {form.kind === "meeting" && <label>Meeting link<input type="url" value={form.link} onChange={e => setForm({ ...form, link: e.target.value })} placeholder="https://meet.google.com/…" /></label>}
          </div>
          <label>{form.kind === "meeting" ? "Agenda / notes" : "Notes"}<textarea rows={3} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} placeholder={form.kind === "meeting" ? "What's always covered in this meeting…" : "How it's done, where things live…"} /></label>
          <div className="modalActions">
            {editId && <button type="button" className="secondary danger moRemove" onClick={() => { const r = rows.find(x => x.id === editId); if (r) remove(r); }}><Trash2 size={15} /> Remove</button>}
            <button type="button" className="secondary" onClick={() => setForm(null)}>Cancel</button>
            <button className="primary" disabled={busy}>{busy ? "Saving…" : editId ? "Save changes" : "Add"}</button>
          </div>
        </form>
      </div>}
    </div>
  );
}
