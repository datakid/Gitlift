import { useSyncExternalStore } from "react";
import { linkState, watchLink, type Link } from "../core/net";
export function useLink(): Link {
  return useSyncExternalStore<Link>(watchLink, linkState, () => "online");
}
