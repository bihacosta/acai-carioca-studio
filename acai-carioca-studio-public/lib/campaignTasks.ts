import { supabase } from "@/lib/supabase";

// To-do tasks that come with a campaign: A gets production and promotion starts, B gets "prepare content".
// Same lead times as the Annual plan (A: 6 and 3 weeks before, B: 7 days before).
const shift = (iso: string, days: number) => {
  const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export type CampaignRow = { id: string; date: string; name: string; priority: string | null; owner?: string | null };

export function tasksFor(r: CampaignRow) {
  const name = r.name.trim() || "Campaign";
  if (r.priority === "A") return [
    { title: `Close the brief and start production: ${name}`, due_date: shift(r.date, -42), priority: "High" },
    { title: `Start promotion: ${name}`, due_date: shift(r.date, -21), priority: "High" }
  ];
  if (r.priority === "B") return [{ title: `Prepare content: ${name}`, due_date: shift(r.date, -7), priority: "Normal" }];
  return [];
}

/** Adds the campaign's tasks that aren't in the To-do yet. Returns how many were added. */
export async function ensureCampaignTasks(workspaceId: string, userId: string, r: CampaignRow): Promise<number> {
  if (!supabase) return 0;
  const wanted = tasksFor(r);
  if (!wanted.length) return 0;
  const { data, error } = await supabase.from("tasks").select("title").eq("workspace_id", workspaceId).eq("campaign_id", r.id);
  if (error) throw error;
  const have = new Set((data || []).map((t: { title: string }) => t.title));
  const fresh = wanted.filter(t => !have.has(t.title));
  if (!fresh.length) return 0;
  const { error: insErr } = await supabase.from("tasks").insert(fresh.map(t => ({
    ...t, workspace_id: workspaceId, created_by: userId, campaign_id: r.id, list_name: "Campaigns",
    details: `From the Annual plan: ${r.name} on ${r.date}.`, assignee: r.owner || null
  })));
  if (insErr) throw insErr;
  return fresh.length;
}
