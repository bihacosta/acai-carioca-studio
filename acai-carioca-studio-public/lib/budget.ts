import { supabase } from "@/lib/supabase";

// Marketing budget: one total per month, split by area. Campaign channels carry a cost and an area,
// which shows how much of each area's money is already committed.
export const AREAS = [
  { key: "social_ads", label: "Social media ads", color: "#651321" },
  { key: "google_ads", label: "Google Ads", color: "#4f6d8a" },
  { key: "store", label: "Store", color: "#b07a1e" },
  { key: "events", label: "Events", color: "#6b4f8a" },
  { key: "influencers", label: "Influencers", color: "#b5573b" },
  { key: "offers", label: "Customer offers", color: "#5f713f" }
] as const;
export type AreaKey = typeof AREAS[number]["key"];
export type MonthBudget = { month: string; total: number; split: Partial<Record<AreaKey, number>> };

export const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
export const monthKey = (iso: string) => iso.slice(0, 7) + "-01";

// Default budget area for a campaign channel, by its name
export function areaForChannel(name: string): AreaKey | "" {
  const n = name.toLowerCase();
  if (n.includes("google")) return "google_ads";
  if (n.includes("instagram") || n.includes("social") || n.includes("ads") || n.includes("tiktok") || n.includes("facebook")) return "social_ads";
  if (n.includes("store") || n.includes("loja") || n.includes("pos")) return "store";
  if (n.includes("event")) return "events";
  if (n.includes("influenc")) return "influencers";
  if (n.includes("loyalty") || n.includes("offer") || n.includes("discount")) return "offers";
  return "";
}

export async function loadBudget(workspaceId: string, year: number): Promise<Record<string, MonthBudget>> {
  if (!supabase) return {};
  const { data, error } = await supabase.from("marketing_budget").select("month,total,split")
    .eq("workspace_id", workspaceId).gte("month", `${year}-01-01`).lte("month", `${year}-12-01`);
  if (error) throw error;
  const out: Record<string, MonthBudget> = {};
  (data || []).forEach((r: any) => { out[r.month] = { month: r.month, total: Number(r.total) || 0, split: r.split || {} }; });
  return out;
}

type CostRow = { date: string; priority: string | null; channels?: { cost?: number | null; area?: string | null }[] };

/** Money already committed by campaigns, per month and area. */
export function committed(rows: CostRow[]) {
  const out: Record<string, Partial<Record<AreaKey, number>>> = {};
  rows.forEach(r => (r.channels || []).forEach(c => {
    const cost = Number(c.cost) || 0;
    if (!cost || !c.area) return;
    const m = monthKey(r.date);
    out[m] = out[m] || {};
    out[m][c.area as AreaKey] = (out[m][c.area as AreaKey] || 0) + cost;
  }));
  return out;
}
