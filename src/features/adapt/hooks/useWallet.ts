"use client";

import { useSyncExternalStore } from "react";
import { EMPTY_WALLET, readWallet, subscribeWallet } from "../lib/context-wallet";

/** The Context Wallet on this device; server render sees the empty wallet. */
export function useWallet() {
  return useSyncExternalStore(subscribeWallet, readWallet, () => EMPTY_WALLET);
}
