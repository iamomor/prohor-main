export function isDemoAccount(userId: string) {
  const configured = process.env.PROHOR_DEMO_ACCOUNT_IDS ?? process.env.PROHOR_DEMO_MOTHER_IDS ?? "";
  return Boolean(userId) && configured.split(",").some(id => id.trim() === userId);
}
