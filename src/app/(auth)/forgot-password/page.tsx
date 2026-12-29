import { ForgotPassword } from "@/features/auth/PasswordRecovery";
export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const next = typeof query.next === "string" ? query.next : "/app";
  const notice = typeof query.error === "string" ? query.error : "";
  return <ForgotPassword next={next} notice={notice} />;
}
