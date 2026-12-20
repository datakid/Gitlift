import { useState } from "react";
import type { Account, Repo } from "../providers/types";
import { getProvider } from "../providers";
export function useAccounts() {
  const [accounts, login] = useState<Record<string, Account>>({}),
    [follow, afterLogin] = useState(false),
    [repos, setRepos] = useState<Repo[]>([]),
    [branches, setBranches] = useState<string[]>([]),
    [provider, choose] = useState("GitHub"),
    [token, secret] = useState("");
  const service = (name: string) => getProvider(name, accounts[name].token);
  return {
    accounts,
    login,
    follow,
    afterLogin,
    repos,
    setRepos,
    branches,
    setBranches,
    provider,
    choose,
    token,
    secret,
    service,
  };
}
