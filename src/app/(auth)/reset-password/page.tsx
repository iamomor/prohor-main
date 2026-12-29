import { ResetPassword } from "@/features/auth/PasswordRecovery";
export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const after = typeof query.after === "string" ? query.after : "/app";
  return <ResetPassword after={after} />;
}
