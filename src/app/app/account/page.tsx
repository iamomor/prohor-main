import { AccountWorkspace } from "@/features/auth/AccountWorkspace";
import { ShowcaseAccount } from "@/features/shusthota/demo/ShowcaseAccount";
import { DoctorOnboarding } from "@/features/bondhon/DoctorOnboarding";
export default function MotherAccountPage() { return <><ShowcaseAccount /><AccountWorkspace /><div className="mt-6"><DoctorOnboarding /></div></>; }
