"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { AREAS, areaForChannel, money, monthKey } from "@/lib/budget";
import { X, Plus, Trash2, Lock, Unlock, Check } from "lucide-react";

// A priority A date of the Annual plan, opened as a campaign:
// owner, one-page brief, channel matrix and retro. Saved on the same annual_plan row.
export type Brief = { objective?: string; message?: string; offer?: string; audience?: string; budget?: string; metric?: string };
export type Channel = { channel: string; deliverable: string; owner: string; status: "To do" | "In progress" | "Ready"; cost?: number | null; area?: string };
export type Retro = { worked?: string; didnt?: string; repeat?: string };
export type Campaign = { id: string; workspaceId?: string; date: string; name: string; kind: string; owner: string | null; brief: Brief; channels: Channel[]; retro: Retro };

export const DEFAULT_CHANNELS = ["Instagram", "Email (Square)", "Store & POS", "Loyalty", "Events", "Operations"];
// Priority B: a lighter plan, one post or story, content ready a week before.
export const B_CHANNELS = ["Feed post", "Reel", "Stories", "Email", "In store"];
export const B_READY_DAYS = 7;
const STATUSES: Channel["status"][] = ["To do", "In progress", "Ready"];
const BRIEF: { key: keyof Brief; label: string; hint: string }[] = [
  { key: "objective", label: "Objective", hint: "What this campaign should achieve" },
  { key: "message", label: "Key message", hint: "The one thing people should remember" },
  { key: "offer", label: "Offer", hint: "Discount, gift, special flavour…" },
  { key: "audience", label: "Audience", hint: "Who it speaks to" },
  { key: "budget", label: "Budget", hint: "e.g. $500 for ads and print" },
  { key: "metric", label: "How we measure it", hint: "e.g. loyalty sign-ups, sales that day" }
];
const RETRO: { key: keyof Retro; label: string }[] = [
  { key: "worked", label: "What worked" },
  { key: "didnt", label: "What didn't work" },
  { key: "repeat", label: "What to repeat next year" }
];

export const channelProgress = (channels: Channel[] | null | undefined) => {
  const used = (channels || []).filter(c => c.deliverable.trim());
  return { ready: used.filter(c => c.status === "Ready").length, total: used.length };
};

const pretty = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });


// Posts, emails and tasks linked to this campaign (their Campaign field), with real progress.
type Linked = { id: string; title: string; status: string; date: string | null; kind: "Post" | "Email" | "Task"; extra?: string };
const DONE: Record<Linked["kind"], string[]> = { Post: ["Approved", "Scheduled", "Published"], Email: ["Approved", "Scheduled", "Sent"], Task: ["Done"] };

function LinkedWork({ campaignId }: { campaignId: string }) {
  const [items, setItems] = useState<Linked[] | null>(null);
  useEffect(() => {
    if (!supabase) { setItems([]); return; }
    let live = true;
    Promise.all([
      supabase.from("posts").select("id,title,status,publish_date,format").eq("campaign_id", campaignId),
      supabase.from("email_campaigns").select("id,title,subject,status,send_date").eq("campaign_id", campaignId),
      supabase.from("tasks").select("id,title,status,due_date").eq("campaign_id", campaignId)
    ]).then(([p, e, t]: any[]) => {
      if (!live) return;
      setItems([
        ...(p.data || []).map((x: any) => ({ id: x.id, title: x.title, status: x.status, date: x.publish_date, kind: "Post" as const, extra: x.format })),
        ...(e.data || []).map((x: any) => ({ id: x.id, title: x.subject || x.title, status: x.status, date: x.send_date, kind: "Email" as const })),
        ...(t.data || []).map((x: any) => ({ id: x.id, title: x.title, status: x.status, date: x.due_date, kind: "Task" as const }))
      ].sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999")));
    });
    return () => { live = false; };
  }, [campaignId]);

  if (items === null) return <p className="cpHelp">Loading…</p>;
  if (!items.length) return <p className="cpHelp">Nothing linked yet. In a post, email or task, choose this campaign in the <b>Campaign</b> field and it shows up here.</p>;
  const sum = (k: Linked["kind"], word: string) => { const l = items.filter(i => i.kind === k); if (!l.length) return null;
    const done = l.filter(i => DONE[k].includes(i.status)).length; return <span key={k}><b>{done}/{l.length}</b> {word}{l.length === 1 ? "" : "s"} {k === "Task" ? "done" : "approved"}</span>; };
  return <>
    <p className="cpSummary">{sum("Post", "post")}{sum("Email", "email")}{sum("Task", "task")}</p>
    <ul className="cpLinked">{items.map(i => <li key={i.kind + i.id} className={DONE[i.kind].includes(i.status) ? "done" : ""}>
      <small>{i.kind === "Post" && i.extra ? i.extra : i.kind}</small><b>{i.title}</b><span>{i.date ? pretty(i.date) : "No date"}</span><em>{i.status}</em>
    </li>)}</ul>
  </>;
}

// How this campaign's costs sit against the month's budget (the Budget tab), area by area.
function BudgetCheck({ campaign, channels }: { campaign: Campaign; channels: Channel[] }) {
  const [state, setState] = useState<{ split: Record<string, number>; total: number; others: Record<string, number> } | null | "none">(null);
  const m = monthKey(campaign.date);
  useEffect(() => {
    if (!supabase) { setState("none"); return; }
    let live = true;
    const end = new Date(Date.parse(m + "T00:00:00Z")); end.setUTCMonth(end.getUTCMonth() + 1); end.setUTCDate(0);
    Promise.all([
      supabase.from("marketing_budget").select("total,split").eq("workspace_id", campaign.workspaceId || "").eq("month", m).maybeSingle(),
      supabase.from("annual_plan").select("id,channels").eq("workspace_id", campaign.workspaceId || "").gte("date", m).lte("date", end.toISOString().slice(0, 10)).neq("id", campaign.id)
    ]).then(([b, rows]: any[]) => {
      if (!live) return;
      if (b.error || !b.data) { setState("none"); return; }
      const others: Record<string, number> = {};
      (rows.data || []).forEach((r: any) => (r.channels || []).forEach((c: any) => { if (c.area && Number(c.cost)) others[c.area] = (others[c.area] || 0) + Number(c.cost); }));
      setState({ split: b.data.split || {}, total: Number(b.data.total) || 0, others });
    });
    return () => { live = false; };
  }, [campaign.id, m]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine: Record<string, number> = {};
  channels.forEach(c => { if (c.area && Number(c.cost)) mine[c.area] = (mine[c.area] || 0) + Number(c.cost); });
  const noArea = channels.filter(c => Number(c.cost) && !c.area).reduce((s, c) => s + Number(c.cost), 0);
  if (state === null) return <p className="cpHelp">Loading…</p>;
  if (state === "none") return <p className="cpHelp">There is no budget for this month yet, or you can't see it. Owners and admins set it in Annual plan › Budget.</p>;
  const areas = AREAS.filter(a => mine[a.key] || Number(state.split[a.key]));
  return <>
    <p className="cpHelp">Each channel's cost comes out of the area you pick in <b>From budget</b>. Other campaigns this month are counted too.</p>
    <ul className="cpBudget">{areas.map(a => {
      const have = Number(state.split[a.key]) || 0, other = state.others[a.key] || 0, me = mine[a.key] || 0, left = have - other - me;
      return <li key={a.key} className={left < 0 ? "over" : ""}>
        <i style={{ background: a.color }} /><b>{a.label}</b>
        <span className="cpBudgetBar"><em style={{ width: `${have ? Math.min(100, (other / have) * 100) : 0}%` }} className="other" /><em style={{ width: `${have ? Math.min(100, (me / have) * 100) : 0}%`, background: a.color }} /></span>
        <span>{money(me)} here{other ? ` · ${money(other)} other campaigns` : ""} · {left < 0 ? <strong>{money(-left)} over</strong> : `${money(left)} left of ${money(have)}`}</span>
      </li>;
    })}</ul>
    {noArea > 0 && <p className="cpHelp cpWarn">{money(noArea)} has no budget area yet: pick one in From budget.</p>}
  </>;
}

export default function CampaignPanel({ campaign, level = "A", productionFrom, promotionFrom, canEdit, onClose, onSave }: {
  campaign: Campaign; level?: "A" | "B"; productionFrom: string; promotionFrom: string; canEdit: boolean;
  onClose: () => void; onSave: (fields: { owner: string | null; brief: Brief; channels: Channel[]; retro: Retro }) => Promise<boolean>;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const frozen = today >= promotionFrom;
  const over = today > campaign.date;
  const [owner, setOwner] = useState(campaign.owner || "");
  const [brief, setBrief] = useState<Brief>({ ...campaign.brief });
  const isB = level === "B";
  const [picked, setPicked] = useState<string[]>(isB ? (campaign.channels || []).map(c => c.channel) : []);
  const [bStatus, setBStatus] = useState<Channel["status"]>((campaign.channels || [])[0]?.status || "To do");
  const [channels, setChannels] = useState<Channel[]>(campaign.channels?.length ? campaign.channels.map(c => ({ ...c }))
    : DEFAULT_CHANNELS.map(channel => ({ channel, deliverable: "", owner: "", status: "To do" as const, cost: null, area: areaForChannel(channel) })));
  const [retro, setRetro] = useState<Retro>({ ...campaign.retro });
  const [offerUnlocked, setOfferUnlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) close(); };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  });

  const touch = () => setDirty(true);
  const setB = (k: keyof Brief, v: string) => { setBrief(b => ({ ...b, [k]: v })); touch(); };
  const setR = (k: keyof Retro, v: string) => { setRetro(r => ({ ...r, [k]: v })); touch(); };
  const setC = (i: number, k: keyof Channel, v: string | number | null) => { setChannels(cs => cs.map((c, j) => j === i ? { ...c, [k]: v } : c)); touch(); };
  const campaignCost = channels.reduce((s, c) => s + (Number(c.cost) || 0), 0);

  function close() {
    if (dirty && canEdit && !window.confirm("Close without saving your changes?")) return;
    onClose();
  }

  async function save() {
    setBusy(true);
    const clean = (o: Record<string, string | undefined>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, (v || "").trim()]).filter(([, v]) => v));
    const ok = await onSave({
      owner: owner.trim() || null,
      brief: clean(brief as Record<string, string>),
      channels: isB ? picked.map(ch => ({ channel: ch, deliverable: "planned", owner: owner.trim(), status: bStatus }))
        : channels.filter(c => c.channel.trim()).map(c => ({ channel: c.channel.trim(), deliverable: c.deliverable.trim(), owner: c.owner.trim(), status: c.status, cost: Number(c.cost) || null, area: c.area || "" })),
      retro: clean(retro as Record<string, string>)
    });
    setBusy(false);
    if (ok) { setDirty(false); onClose(); }
  }

  const prog = channelProgress(channels);
  const offerLocked = frozen && !offerUnlocked && !!campaign.brief.offer;

  return (
    <div className="cpBackdrop" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <aside className="cpPanel" role="dialog" aria-modal="true" aria-label={`Campaign: ${campaign.name}`}>
        <header className="cpTop">
          <div>
            <p className="apEyebrow">{isB ? "Priority B plan" : "Campaign"} · {pretty(campaign.date)}</p>
            <h2>{campaign.name || "Untitled date"}</h2>
            {isB ? <p className="cpDates"><span className={today >= productionFrom ? "past" : ""}>Content due {pretty(productionFrom)}</span><span>{bStatus}</span></p> : <p className="cpDates">
              <span className={today >= productionFrom ? "past" : ""}>Brief closes {pretty(productionFrom)}</span>
              <span className={frozen ? "past" : ""}>Offer frozen {pretty(promotionFrom)}</span>
              {prog.total > 0 && <span>{prog.ready} of {prog.total} channels ready</span>}
            </p>}
          </div>
          <button className="cpClose" aria-label="Close" onClick={close}><X size={18} /></button>
        </header>

        {isB ? <fieldset className="cpBody" disabled={!canEdit}>
          <section className="cpSection">
            <h3>Who and what</h3>
            <p className="cpHelp">A lighter plan for a B date: a post or a story, due a week before.</p>
            <div className="cpGrid">
              <label><span>Owner</span><input className="cpField" value={owner} onChange={e => { setOwner(e.target.value); touch(); }} placeholder="Name or email" /></label>
              <label><span>Status</span><select className={"cpField cpStatus st" + bStatus.replace(" ", "")} value={bStatus} onChange={e => { setBStatus(e.target.value as Channel["status"]); touch(); }}>{STATUSES.map(x => <option key={x}>{x}</option>)}</select></label>
              <label className="wide"><span>Idea</span><textarea rows={1} value={brief.message || ""} placeholder="What the post or story says" onChange={e => setB("message", e.target.value)} /></label>
              <label className="wide"><span>Offer <i className="cpOptional">optional</i></span><textarea rows={1} value={brief.offer || ""} placeholder="Only if there is one" onChange={e => setB("offer", e.target.value)} /></label>
            </div>
          </section>
          <section className="cpSection">
            <h3>Where it goes out</h3>
            <div className="cpChips">{B_CHANNELS.map(ch => { const on = picked.includes(ch); return <button type="button" key={ch} className={on ? "on" : ""} aria-pressed={on} onClick={() => { setPicked(cur => on ? cur.filter(x => x !== ch) : [...cur, ch]); touch(); }}>{on && <Check size={12} />}{ch}</button>; })}</div>
          </section>
          <section className="cpSection"><h3>Linked work</h3><LinkedWork campaignId={campaign.id} /></section>
          <section className={"cpSection" + (over ? " cpRetroNow" : "")}>
            <h3>How did it go?</h3>
            <div className="cpGrid"><label className="wide"><textarea rows={1} value={retro.worked || ""} placeholder={over ? "One line is enough" : `After ${pretty(campaign.date)}`} onChange={e => setR("worked", e.target.value)} /></label></div>
          </section>
        </fieldset> : <fieldset className="cpBody" disabled={!canEdit}>
          <section className="cpSection">
            <h3>Owner</h3>
            <p className="cpHelp">One person answers for the whole campaign and brings in the other areas.</p>
            <input className="cpField" value={owner} onChange={e => { setOwner(e.target.value); touch(); }} placeholder="Name or email" />
          </section>

          <section className="cpSection">
            <h3>Brief</h3>
            <p className="cpHelp">One page, closed by {pretty(productionFrom)}, when production starts.</p>
            <div className="cpGrid">
              {BRIEF.map(f => f.key === "budget" ? <div key="budget" className="cpBudgetField">
                <span>Budget</span>
                <p><b>{campaignCost ? money(campaignCost) : "$0"}</b> {campaignCost ? "from the channel costs below" : "Add a cost to each channel below"}</p>
                {brief.budget && !campaignCost && <small>Earlier note: “{brief.budget}”</small>}
              </div> : <label key={f.key} className={f.key === "objective" || f.key === "message" ? "wide" : ""}>
                <span>{f.label}{f.key === "offer" && offerLocked && <em><Lock size={11} /> frozen</em>}</span>
                <textarea rows={1} value={brief[f.key] || ""} placeholder={f.hint} disabled={f.key === "offer" && offerLocked} onChange={e => setB(f.key, e.target.value)} />
                {f.key === "offer" && offerLocked && canEdit && <button type="button" className="cpUnlock" onClick={() => setOfferUnlocked(true)}><Unlock size={12} /> Promotion has started. Change the offer anyway</button>}
              </label>)}
            </div>
          </section>

          <section className="cpSection">
            <h3>Channels</h3>
            <p className="cpHelp">What each area delivers, who does it and what it costs. Leave a channel empty if it isn't part of this campaign.{campaignCost > 0 && <> Campaign cost: <b>{money(campaignCost)}</b>.</>}</p>
            <div className="cpMatrix">
              <div className="cpRow cpHeadRow"><span>Channel</span><span>Delivers</span><span>Who</span><span>Status</span><span /></div>
              {channels.map((c, i) => <div key={i} className={"cpRow st" + c.status.replace(" ", "")}>
                <input value={c.channel} onChange={e => setC(i, "channel", e.target.value)} aria-label="Channel" />
                <input value={c.deliverable} onChange={e => setC(i, "deliverable", e.target.value)} placeholder="e.g. 3 posts and a reel" aria-label={`${c.channel}: delivers`} />
                <input value={c.owner} onChange={e => setC(i, "owner", e.target.value)} placeholder="Who" aria-label={`${c.channel}: who`} />
                <select value={c.status} onChange={e => setC(i, "status", e.target.value)} aria-label={`${c.channel}: status`}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
                <div className="cpCost">
                  <label>Cost<input inputMode="decimal" value={c.cost ? String(c.cost) : ""} placeholder="$0" onChange={e => { const n = Number(e.target.value.replace(/[^0-9.]/g, "")); setC(i, "cost", Number.isFinite(n) && n ? n : null); }} aria-label={`${c.channel}: cost`} /></label>
                  <label>From budget<select value={c.area || ""} onChange={e => setC(i, "area", e.target.value)} aria-label={`${c.channel}: budget area`}><option value="">No budget</option>{AREAS.map(a => <option key={a.key} value={a.key}>{a.label}</option>)}</select></label>
                </div>
                {canEdit ? <button type="button" className="apRemove" aria-label={`Remove ${c.channel}`} onClick={() => { setChannels(cs => cs.filter((_, j) => j !== i)); touch(); }}><Trash2 size={13} /></button> : <span />}
              </div>)}
              {canEdit && <button type="button" className="cpAddRow" onClick={() => { setChannels(cs => [...cs, { channel: "", deliverable: "", owner: "", status: "To do", cost: null, area: "" }]); touch(); }}><Plus size={13} /> Add a channel</button>}
            </div>
          </section>

          <section className="cpSection"><h3>Budget for {new Date(campaign.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</h3><BudgetCheck campaign={campaign} channels={channels} /></section>
          <section className="cpSection"><h3>Linked work</h3><LinkedWork campaignId={campaign.id} /></section>
          <section className={"cpSection" + (over ? " cpRetroNow" : "")}>
            <h3>Retro</h3>
            <p className="cpHelp">{over ? "The date has passed: take ten minutes with the team." : `Fill this in after ${pretty(campaign.date)}. It feeds next year's plan.`}</p>
            <div className="cpGrid">
              {RETRO.map(f => <label key={f.key} className="wide"><span>{f.label}</span>
                <textarea rows={1} value={retro[f.key] || ""} onChange={e => setR(f.key, e.target.value)} /></label>)}
            </div>
          </section>
        </fieldset>}

        <footer className="cpFoot">
          {canEdit ? <>
            <button className="secondary" onClick={close} disabled={busy}>Cancel</button>
            <button className="primary" onClick={save} disabled={busy || !dirty}><Check size={15} /> {busy ? "Saving…" : isB ? "Save plan" : "Save campaign"}</button>
          </> : <button className="secondary" onClick={onClose}>Close</button>}
        </footer>
      </aside>
    </div>
  );
}
