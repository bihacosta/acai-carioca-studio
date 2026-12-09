"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { AREAS, money, type AreaKey, type MonthBudget } from "@/lib/budget";
import { Copy } from "lucide-react";

// The year's marketing budget: one total per month, split by area, against what campaigns have committed.
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const num = (v: string) => { const n = Number(v.replace(/[^0-9.]/g, "")); return Number.isFinite(n) ? n : 0; };

export default function BudgetTab({ workspaceId, userId, year, canEdit, budget, spent, onChanged, onNotice }: {
  workspaceId: string; userId: string; year: number; canEdit: boolean;
  budget: Record<string, MonthBudget>; spent: Record<string, Partial<Record<AreaKey, number>>>;
  onChanged: (b: Record<string, MonthBudget>) => void; onNotice: (msg: string) => void;
}) {
  const months = useMemo(() => SHORT.map((_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`), [year]);
  const [draft, setDraft] = useState<Record<string, MonthBudget>>({});
  const [mode, setMode] = useState<"$" | "%">("$");
  useEffect(() => { setDraft(Object.fromEntries(months.map(m => [m, budget[m] || { month: m, total: 0, split: {} }]))); }, [budget, months]);

  async function persist(m: string, b: MonthBudget) {
    if (!supabase) return;
    const { error } = await supabase.from("marketing_budget").upsert({ workspace_id: workspaceId, month: m, total: b.total, split: b.split, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: "workspace_id,month" });
    if (error) { onNotice("Could not save the budget: " + error.message); return; }
    onChanged({ ...budget, [m]: b });
  }
  const setTotal = (m: string, v: string) => setDraft(d => ({ ...d, [m]: { ...d[m], total: num(v) } }));
  const setArea = (m: string, a: AreaKey, v: string) => setDraft(d => {
    const b = d[m]; const amount = mode === "%" ? Math.round(b.total * num(v)) / 100 : num(v);
    return { ...d, [m]: { ...b, split: { ...b.split, [a]: amount } } };
  });
  const commit = (m: string) => { const b = draft[m]; const old = budget[m]; if (!old || JSON.stringify(old) !== JSON.stringify(b)) persist(m, b); };

  async function copyFirst() {
    const src = draft[months[0]];
    if (!src || !src.total) { onNotice("Fill in January first, then copy it to the other months."); return; }
    if (!window.confirm(`Copy January (${money(src.total)}) to every month of ${year}? This replaces what the other months have.`)) return;
    const next = { ...budget };
    for (const m of months.slice(1)) {
      const b = { month: m, total: src.total, split: { ...src.split } };
      const { error } = await supabase!.from("marketing_budget").upsert({ workspace_id: workspaceId, month: m, total: b.total, split: b.split, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: "workspace_id,month" });
      if (error) { onNotice("Could not copy: " + error.message); return; }
      next[m] = b;
    }
    onChanged(next); onNotice(`January's budget copied to every month of ${year}.`);
  }

  const allocated = (b?: MonthBudget) => AREAS.reduce((s, a) => s + (Number(b?.split[a.key]) || 0), 0);
  const used = (m: string) => AREAS.reduce((s, a) => s + (spent[m]?.[a.key] || 0), 0);
  const yearTotal = months.reduce((s, m) => s + (draft[m]?.total || 0), 0);
  const yearUsed = months.reduce((s, m) => s + used(m), 0);
  const peak = Math.max(1, ...months.map(m => Math.max(draft[m]?.total || 0, used(m))));

  return (
    <div className="bt">
      <div className="btTop">
        <div className="btStats">
          <div><b>{money(yearTotal)}</b><small>budget for {year}</small></div>
          <div><b>{money(yearUsed)}</b><small>committed by campaigns</small></div>
          <div><b>{money(Math.max(0, yearTotal - yearUsed))}</b><small>still free</small></div>
        </div>
        <div className="btLegend">{AREAS.map(a => <span key={a.key}><i style={{ background: a.color }} />{a.label}</span>)}</div>
      </div>

      <section className="btChart" aria-label={`Budget by month, ${year}`}>
        {months.map((m, i) => {
          const b = draft[m]; const total = b?.total || 0; const u = used(m);
          return <div className="btCol" key={m} title={`${MONTHS[i]}: ${money(total)} budget, ${money(u)} committed`}>
            <div className="btBarWrap">
              <div className="btBar" style={{ height: `${(total / peak) * 100}%` }}>
                {AREAS.map(a => { const v = Number(b?.split[a.key]) || 0; return v ? <span key={a.key} style={{ background: a.color, flexGrow: v }} /> : null; })}
                {total > allocated(b) && <span className="btFree" style={{ flexGrow: total - allocated(b) }} />}
              </div>
              {u > 0 && <div className={"btUsed" + (u > total ? " over" : "")} style={{ bottom: `${Math.min(u / peak, 1) * 100}%` }} />}
            </div>
            <b>{money(total)}</b><small>{SHORT[i]}</small>
          </div>;
        })}
        <p className="btChartNote">Each bar is the month's budget, split by area (grey is not assigned yet). The line marks what campaigns have committed.</p>
      </section>

      <div className="btTools">
        <h3>Month by month</h3>
        <div className="btMode" role="group" aria-label="Show areas in">{(["$", "%"] as const).map(x => <button key={x} className={mode === x ? "on" : ""} onClick={() => setMode(x)}>{x === "$" ? "Dollars" : "Percent"}</button>)}</div>
        {canEdit && <button className="apCampaign" onClick={copyFirst}><Copy size={13} /> Copy January to every month</button>}
      </div>
      <div className="btTable">
        <table>
          <thead><tr><th>Month</th><th>Budget</th>{AREAS.map(a => <th key={a.key}><i style={{ background: a.color }} />{a.label}</th>)}<th>Not assigned</th></tr></thead>
          <tbody>{months.map((m, i) => {
            const b = draft[m]; if (!b) return null;
            const free = b.total - allocated(b);
            return <tr key={m}>
              <td className="btMonth">{MONTHS[i]}</td>
              <td>{canEdit ? <input inputMode="decimal" value={b.total ? String(b.total) : ""} placeholder="$0" onChange={e => setTotal(m, e.target.value)} onBlur={() => commit(m)} aria-label={`${MONTHS[i]} budget`} /> : money(b.total)}</td>
              {AREAS.map(a => {
                const v = Number(b.split[a.key]) || 0; const s = spent[m]?.[a.key] || 0;
                const shown = mode === "%" ? (b.total ? String(Math.round((v / b.total) * 1000) / 10) : "") : (v ? String(v) : "");
                return <td key={a.key} className={s > v ? "over" : ""}>
                  {canEdit ? <input inputMode="decimal" value={shown} placeholder={mode === "%" ? "0%" : "$0"} onChange={e => setArea(m, a.key, e.target.value)} onBlur={() => commit(m)} aria-label={`${MONTHS[i]}, ${a.label}`} />
                    : <span>{mode === "%" ? (b.total ? `${Math.round((v / b.total) * 100)}%` : "–") : (v ? money(v) : "–")}</span>}
                  {s > 0 && <small>{money(s)} committed</small>}
                </td>;
              })}
              <td className={"btFreeCell" + (free < 0 ? " over" : "")}>{b.total ? (free < 0 ? `${money(-free)} over` : money(free)) : "–"}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {!canEdit && <p className="apQuiet">Only owners and admins can change the budget.</p>}
    </div>
  );
}
