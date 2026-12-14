import { test, expect } from "@playwright/test";
import { isDemoAccount } from "../../src/lib/demo-accounts";

test("demo access uses only configured account IDs and fails closed", () => {
  const previousAccounts = process.env.PROHOR_DEMO_ACCOUNT_IDS;
  const previousMother = process.env.PROHOR_DEMO_MOTHER_IDS;
  const mother = "a6000000-0000-4000-8000-000000000011";
  const supporter = "a6000000-0000-4000-8000-000000000022";
  const ordinaryUser = "a6000000-0000-4000-8000-000000000033";
  try {
    process.env.PROHOR_DEMO_ACCOUNT_IDS = ` ${mother}, ${supporter} `;
    expect(isDemoAccount(mother)).toBe(true);
    expect(isDemoAccount(supporter)).toBe(true);
    expect(isDemoAccount(ordinaryUser)).toBe(false);
    expect(isDemoAccount("test.mother@prohor.demo")).toBe(false);
    expect(isDemoAccount("mother@prohor.local")).toBe(false);
    expect(isDemoAccount("")).toBe(false);
    delete process.env.PROHOR_DEMO_ACCOUNT_IDS;
    process.env.PROHOR_DEMO_MOTHER_IDS = mother;
    expect(isDemoAccount(mother)).toBe(true);
    expect(isDemoAccount(supporter)).toBe(false);
    delete process.env.PROHOR_DEMO_MOTHER_IDS;
    expect(isDemoAccount(mother)).toBe(false);
  } finally {
    if (previousAccounts === undefined) delete process.env.PROHOR_DEMO_ACCOUNT_IDS;
    else process.env.PROHOR_DEMO_ACCOUNT_IDS = previousAccounts;
    if (previousMother === undefined) delete process.env.PROHOR_DEMO_MOTHER_IDS;
    else process.env.PROHOR_DEMO_MOTHER_IDS = previousMother;
  }
});
