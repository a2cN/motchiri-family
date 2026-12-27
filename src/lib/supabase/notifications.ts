import { getSupabase } from "./client";

/** 直近の週次通知に、送れていない宛先があれば、その日付(YYYY-MM-DD)。分からないとき(電波が無いなど)は null。 */
export async function fetchFailedDigest(householdId: string, signal: AbortSignal): Promise<string | null> {
  try {
    const { data, error } = await getSupabase()
      .from("notification_log")
      .select("sent_for,user_id,ok")
      .eq("household_id", householdId)
      .order("sent_for", { ascending: false })
      .limit(20)
      .abortSignal(signal);
    if (error || data.length === 0) return null;
    const latest = data.filter((r) => r.sent_for === data[0].sent_for);
    const delivered = new Set(latest.filter((r) => r.ok).map((r) => r.user_id));
    return latest.every((r) => delivered.has(r.user_id)) ? null : data[0].sent_for;
  } catch {
    return null;
  }
}
