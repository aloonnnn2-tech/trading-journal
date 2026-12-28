import { getUserIdFromHeader } from "@/lib/supabase/auth";
import type { PopupPath } from "@/lib/checklist-popup/constants";
import { ChecklistCard } from "./checklist-card";

/** The stop-loss checklist offer, for visitors who aren't signed in. */
export async function ChecklistPopup({ path }: { path: PopupPath }) {
  if (await getUserIdFromHeader()) return null;
  return <ChecklistCard path={path} />;
}
