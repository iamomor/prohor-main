import { BondhonWorkspace } from "@/features/bondhon/BondhonWorkspace";
import { notFound } from "next/navigation";
/** Local visual fixture; the signed-in application remains /app/bondhon. */
export default function Preview() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <main style={{ maxWidth: 1120, margin: "auto", padding: 20 }}><BondhonWorkspace profile={{ user_id: "00000000-0000-4000-8000-000000000001", display_name: "Synthetic preview", role: "mother" }} /></main>;
}
