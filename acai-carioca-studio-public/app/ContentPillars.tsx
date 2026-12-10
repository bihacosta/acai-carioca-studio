"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Pencil, Plus, Sparkles, Trash2, X, Layers } from "lucide-react";
import MonthPicker from "./MonthPicker";

// Content pillars: the themes the client's content is built on, the share each should have, and the real mix.
export type Pillar = { id: string; name: string; description: string | null; share: number | null; color: string | null; topics: string[]; formats: string | null; sort_order: number };
export const DEFAULT_PILLARS = ["Product", "Lifestyle", "Promotion", "Brand Awareness", "Community"];
const PALETTE = ["#651321", "#b07a1e", "#5f713f", "#6b4f8a", "#c0605a", "#2f6f7a", "#8a7570"];
const STARTERS: Omit<Pillar, "id" | "sort_order">[] = [
  { name: "Product", share: 30, color: PALETTE[0], description: "What the brand sells, shown at its best.", topics: ["Close-ups and details", "New items and launches", "How it's made"], formats: "Carousel, Reel" },
  { name: "Lifestyle", share: 25, color: PALETTE[2], description: "The life around the product: moments, places and moods the audience wants.", topics: ["Everyday moments", "Seasonal moods", "Where it fits in the day"], formats: "Reel, Story" },
  { name: "Promotion", share: 15, color: PALETTE[1], description: "Offers and reasons to buy now.", topics: ["Deals and bundles", "Loyalty program", "Holidays and key dates"], formats: "Post, Story" },
  { name: "Brand Awareness", share: 15, color: PALETTE[3], description: "Who the brand is and why it's different.", topics: ["Brand story", "What sets us apart", "Behind the scenes"], formats: "Reel, Carousel" },
  { name: "Community", share: 15, color: PALETTE[4], description: "Customers, team and neighbors in the spotlight.", topics: ["Customer reposts and UGC", "Local partners and events", "Team faces"], formats: "Story, Post" }
];
type Form = { name: string; description: string; share: string; color: string; topics: string; formats: string };
type MixPost = { pillar: string; publish_date: string | null; format: string };

export default function ContentPillars({ workspaceId, userId, canEdit, posts, onNotice, onChanged }: {
  workspaceId: string; userId: string; canEdit: boolean; posts: MixPost[]; onNotice: (msg: string) => void; onChanged?: (names: string[]) => void;
}) {
  const [rows, setRows] = useState<Pillar[] | null>(null);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [form, setForm] = useState<Form | null>(null);
  const [edit, setEdit] = useState<Pillar | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    if (!supabase) return;
    const { data, error } = await supabase.from("content_pillars").select("id,name,description,share,color,topics,formats,sort_order").eq("workspace_id", workspaceId).order("sort_order").order("created_at");
    if (error) { onNotice("Could not load the pillars: " + error.message); setRows([]); return; }
    const list = (data || []) as Pillar[];
    setRows(list); onChanged?.(list.map(p => p.name));
  }
  useEffect(() => { setRows(null); load(); }, [workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const monthPosts = useMemo(() => posts.filter(p => p.publish_date?.startsWith(month) && p.format !== "Story"), [posts, month]);
  const counts = useMemo(() => { const c: Record<string, number> = {}; monthPosts.forEach(p => { c[p.pillar] = (c[p.pillar] || 0) + 1; }); return c; }, [monthPosts]);
  const total = monthPosts.length;
  const targetSum = (rows || []).reduce((s, p) => s + (p.share || 0), 0);
  const colorOf = (p: Pillar, i: number) => p.color || PALETTE[i % PALETTE.length];
  const unlisted = Object.keys(counts).filter(k => !(rows || []).some(p => p.name === k));

  function openNew() { setEdit(null); setForm({ name: "", description: "", share: "", color: PALETTE[(rows || []).length % PALETTE.length], topics: "", formats: "" }); }
  function openEdit(p: Pillar, i: number) { setEdit(p); setForm({ name: p.name, description: p.description || "", share: p.share != null ? String(p.share) : "", color: colorOf(p, i), topics: p.topics.join("\n"), formats: p.formats || "" }); }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !form) return;
    const name = form.name.trim(); if (!name) return;
    const shareN = form.share.trim() === "" ? null : Math.max(0, Math.min(100, Math.round(Number(form.share) || 0)));
    const row = { name, description: form.description.trim() || null, share: shareN, color: form.color, topics: form.topics.split("\n").map(t => t.trim()).filter(Boolean), formats: form.formats.trim() || null, updated_at: new Date().toISOString() };
    setBusy(true);
    const { error } = edit
      ? await supabase.from("content_pillars").update(row).eq("id", edit.id)
      : await supabase.from("content_pillars").insert({ ...row, workspace_id: workspaceId, created_by: userId, sort_order: (rows || []).length });
    if (error) { setBusy(false); onNotice(error.message.includes("duplicate") ? "There's already a pillar with that name." : "Could not save: " + error.message); return; }
    // Renaming keeps existing posts in the pillar
    if (edit && edit.name !== name) {
      const { error: e2 } = await supabase.from("posts").update({ pillar: name }).eq("workspace_id", workspaceId).eq("pillar", edit.name);
      if (e2) onNotice("Pillar renamed, but posts still show the old name: " + e2.message);
    }
    setBusy(false); setForm(null); setEdit(null);
    onNotice(edit ? "Pillar saved." : "Pillar added."); load();
  }

  async function remove(p: Pillar) {
    if (!supabase) return;
    const used = posts.filter(x => x.pillar === p.name).length;
    if (!window.confirm(`Remove the "${p.name}" pillar?${used ? ` ${used} post${used === 1 ? "" : "s"} keep the label, but it won't be offered for new posts.` : ""}`)) return;
    const { error } = await supabase.from("content_pillars").delete().eq("id", p.id);
    if (error) { onNotice("Could not remove: " + error.message); return; }
    setForm(null); setEdit(null); load();
  }

  async function addStarters() {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("content_pillars").insert(STARTERS.map((s, i) => ({ ...s, workspace_id: workspaceId, created_by: userId, sort_order: i })));
    setBusy(false);
    if (error) { onNotice("Could not add: " + error.message); return; }
    onNotice("Five pillars added. Adjust the descriptions and shares to fit this client.");
    load();
  }

  if (!rows) return <p className="apQuiet">Loading…</p>;

  return (
    <div className="pil">
      {rows.length === 0 ? <div className="empty moEmpty">
        <Layers size={28} />
        <h3>What is this brand's content built on?</h3>
        <p>Pillars are the 3–6 themes every post comes back to. Set the share each one should have, and see how the month's posts are really split.</p>
        {canEdit && <div className="moEmptyActions">
          <button className="primary" disabled={busy} onClick={addStarters}><Sparkles size={16} /> Start with the current five</button>
          <button className="secondary" onClick={openNew}><Plus size={16} /> Add a pillar</button>
        </div>}
      </div> : <>
        <section className="pilMix" aria-label="Content mix">
          <div className="pilMixHead">
            <div><h3>The mix</h3><p className="apQuiet">{total ? `${total} feed post${total === 1 ? "" : "s"} this month (stories not counted)` : "No feed posts dated this month yet."}</p></div>
            <MonthPicker value={month} onChange={setMonth} />
          </div>
          <div className="pilBars">
            <div className="pilBarRow"><small>Target</small><div className="pilBar">{rows.map((p, i) => p.share ? <span key={p.id} style={{ flexGrow: p.share, background: colorOf(p, i) }} title={`${p.name}: ${p.share}%`} /> : null)}{targetSum < 100 && <span className="pilGap" style={{ flexGrow: 100 - targetSum }} />}</div></div>
            <div className="pilBarRow"><small>Actual</small><div className="pilBar">{total ? <>{rows.map((p, i) => counts[p.name] ? <span key={p.id} style={{ flexGrow: counts[p.name], background: colorOf(p, i) }} title={`${p.name}: ${counts[p.name]}`} /> : null)}{unlisted.map(k => <span key={k} className="pilGap" style={{ flexGrow: counts[k] }} title={`${k}: ${counts[k]}`} />)}</> : <span className="pilGap" style={{ flexGrow: 1 }} />}</div></div>
          </div>
          {targetSum !== 100 && rows.some(p => p.share) && <p className="pilWarn">Targets add up to {targetSum}%{targetSum < 100 ? ` — ${100 - targetSum}% not assigned` : " — more than 100%"}.</p>}
          {unlisted.length > 0 && <p className="apQuiet">Also this month, under labels that aren't pillars: {unlisted.map(k => `${k} (${counts[k]})`).join(", ")}.</p>}
        </section>

        <div className="pilGridHead"><h3>Pillars</h3>{canEdit && <button className="secondary compact" onClick={openNew}><Plus size={15} /> Add pillar</button>}</div>
        <ul className="pilGrid">
          {rows.map((p, i) => {
            const n = counts[p.name] || 0; const actual = total ? Math.round((n / total) * 100) : 0;
            const off = p.share != null && total >= 4 ? actual - p.share : 0;
            return <li key={p.id} className="pilCard" style={{ "--pillar": colorOf(p, i) } as React.CSSProperties}>
              <div className="pilCardHead">
                <i className="pilDot" />
                <h4>{p.name}</h4>
                {p.share != null && <span className="pilShare">{p.share}%</span>}
                {canEdit && <span className="pilCardActions">
                  <button className="iconButton" aria-label={`Edit ${p.name}`} onClick={() => openEdit(p, i)}><Pencil size={14} /></button>
                  <button className="iconButton" aria-label={`Remove ${p.name}`} onClick={() => remove(p)}><Trash2 size={14} /></button>
                </span>}
              </div>
              {p.description && <p className="pilDesc">{p.description}</p>}
              {p.topics.length > 0 && <div className="pilTopics">{p.topics.map(t => <span key={t}>{t}</span>)}</div>}
              {p.formats && <p className="pilFormats">Best as: {p.formats}</p>}
              <p className={"pilCount" + (Math.abs(off) >= 10 ? " off" : "")}>{n} post{n === 1 ? "" : "s"} this month{total ? ` · ${actual}%` : ""}{Math.abs(off) >= 10 && (off > 0 ? " · above target" : " · below target")}</p>
            </li>;
          })}
        </ul>
        {!canEdit && <p className="apQuiet">Only owners, admins and editors can change the pillars.</p>}
      </>}

      {form && <div className="modalBackdrop" onMouseDown={e => { if (e.target === e.currentTarget) setForm(null); }}>
        <form className="modal taskModal" onSubmit={save}>
          <div className="modalHead"><div><p className="eyebrow">Content pillars</p><h2>{edit ? "Edit pillar" : "Add a pillar"}</h2></div><button type="button" className="iconButton" onClick={() => setForm(null)}><X size={18} /></button></div>
          <label>Name<input required autoFocus={!edit} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex: Product" /></label>
          {edit && edit.name !== form.name.trim() && form.name.trim() && <p className="apQuiet">Posts labeled “{edit.name}” will move to “{form.name.trim()}”.</p>}
          <label>What it's about<textarea rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="One or two lines the whole team can follow" /></label>
          <div className="formGrid">
            <label>Share of content (%)<input type="number" min={0} max={100} value={form.share} onChange={e => setForm({ ...form, share: e.target.value })} placeholder="Ex: 30" /></label>
            <label>Best formats<input value={form.formats} onChange={e => setForm({ ...form, formats: e.target.value })} placeholder="Ex: Reel, Carousel" /></label>
          </div>
          <label>Topic ideas (one per line)<textarea rows={4} value={form.topics} onChange={e => setForm({ ...form, topics: e.target.value })} placeholder={"Ex: New flavors\nBehind the counter"} /></label>
          <div className="pilColors" role="radiogroup" aria-label="Color">{PALETTE.map(c => <button type="button" key={c} role="radio" aria-checked={form.color === c} aria-label={c} className={form.color === c ? "on" : ""} style={{ background: c }} onClick={() => setForm({ ...form, color: c })} />)}</div>
          <div className="modalActions">
            <button type="button" className="secondary" onClick={() => setForm(null)}>Cancel</button>
            <button className="primary" disabled={busy}>{busy ? "Saving…" : edit ? "Save changes" : "Add pillar"}</button>
          </div>
        </form>
      </div>}
    </div>
  );
}
