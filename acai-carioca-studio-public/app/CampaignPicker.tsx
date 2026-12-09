"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

// Picks the Annual plan campaign (a priority A or B date) that a post, email or task belongs to.
type Option = { id: string; date: string; name: string; priority: string };

const pretty = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default function CampaignPicker({ workspaceId, value, onChange, disabled }: {
  workspaceId: string; value: string; onChange: (id: string) => void; disabled?: boolean;
}) {
  const [options, setOptions] = useState<Option[]>([]);
  useEffect(() => {
    if (!supabase || !workspaceId) return;
    let live = true;
    supabase.from("annual_plan").select("id,date,name,priority").eq("workspace_id", workspaceId).in("priority", ["A", "B"]).order("date").limit(500)
      .then(({ data }: any) => { if (live) setOptions((data || []) as Option[]); });
    return () => { live = false; };
  }, [workspaceId]);

  const today = new Date().toISOString().slice(0, 10);
  // Upcoming campaigns first; past ones only if this item is already linked to one.
  const upcoming = options.filter(o => o.date >= today || o.id === value);
  return (
    <select value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
      <option value="">No campaign</option>
      {upcoming.map(o => <option key={o.id} value={o.id}>{pretty(o.date)} · {o.name || "Untitled"} ({o.priority})</option>)}
    </select>
  );
}
