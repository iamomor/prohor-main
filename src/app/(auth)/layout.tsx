import { AuthShell } from "@/features/auth/AuthShell";
import { InitialLanguage } from "@/i18n/initial-language";
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <InitialLanguage><AuthShell entry>{children}</AuthShell></InitialLanguage>;
}
