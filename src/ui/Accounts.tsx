import { ArrowUpRight, LockKeyhole, Unplug } from "lucide-react";
import {clients,authorize} from '../providers/oauth';
import { Mark } from "./Icon";
import { getProvider } from "../providers";
import { loadRepos } from "../providers/trees";
import type { WorkspaceState } from "../state/useWorkspace";
const guides: Record<string, { url: string; steps: string[] }> = {
  GitHub: {
    url: "https://github.com/settings/personal-access-tokens/new?name=GitLift&description=Edit+files+with+GitLift&expires_in=30&contents=write&pull_requests=write",
    steps: ["Open GitHub. The name and permissions are already filled in.", "Under Repository access, choose the repositories you want to edit.", "Generate the token, copy it and paste it below."],
  },
  GitLab: {
    url: "https://gitlab.com/-/user_settings/personal_access_tokens?name=GitLift&scopes=api",
    steps: ["Open GitLab. The name and the api scope are already filled in.", "Choose a short expiry date.", "Create the token, copy it and paste it below."],
  },
  Codeberg: {
    url: "https://codeberg.org/user/settings/applications",
    steps: ["Open Codeberg and name the token GitLift.", "Allow read:user and write:repository. Add write:issue for proposals.", "Generate the token, copy it and paste it below."],
  },
};
export function Accounts({ state }: { state: WorkspaceState }) {
  const {
    modal,
    run,
    token,
    provider,
    login,
    setRepos,
    d,
    patch,
    follow,
    open,
    notify,
    hosts,
    busy,
    choose,
    secret,
    warn,
    accounts,
    setBranches,
    connect,
  } = state;

  return (
    <>
      {modal === "Connect account" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run("Connecting", async () => {
              const clean = token.trim();
              if (
                !clean ||
                /\s/.test(clean) ||
                (provider==='Codeberg'&&/^(gh\w_|github_pat_|glpat-)/.test(clean))||
                (provider === "GitLab"
                  ? /^(gh\w_|github_pat_)/
                  : /^glpat-/
                ).test(clean)
              )
                throw Error("Check the token and provider before connecting.");
              const api = getProvider(provider, clean);
              const user = await api.login();
              login((old) => ({
                ...old,
                [provider]: { provider, token: clean, user, remember:state.remember },
              }));
              setRepos([]);
              if (!d.mirror && provider !== d.provider)
                patch({ provider, repo: "", branch: "" });
              if (follow) {
                open("Select repository");
                setRepos(await loadRepos(provider, () => api.repos()));
              } else open();
              notify("Connected as " + user);
            });
          }}
        >
          <div className="switch">
            {(follow ? [provider] : hosts).map((p) => (
              <button
                type="button"
                key={p}
                className={provider === p ? "active" : ""}
                disabled={!!busy}
                onClick={() => {
                  choose(p);
                  secret("");
                  warn("");
                }}
              >
                <Mark name={p} />
                {p}
              </button>
            ))}
          </div>
          <p>
            <input type="checkbox" checked={state.remember} onChange={e=>state.retain(e.target.checked)} aria-label="Remember until tab closes" style={{width:16,height:16}}/> Remember until I close this tab (session storage)
          </p>
          {clients[provider]&&<><p>{provider==='GitLab'?'GitLab sign-in requests broad API access to write changes and manage proposals.':'GitHub Apps let you select repositories. A same-origin exchange service handles the sign-in code and token.'} Save your draft first. Accounts not remembered will disconnect.</p><button type="button" className="primary" disabled={!!busy||state.saved!=='Saved locally'} onClick={()=>run('Opening sign-in',()=>authorize(provider,state.remember))}>Sign in with {provider}</button><strong>Advanced · Personal token</strong></>}
          <ol className="guide">
            {guides[provider].steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          <a className="outlineBtn" href={guides[provider].url} target="_blank" rel="noreferrer">
            Create a token on {provider} <ArrowUpRight />
          </a>
          <label>
            Access token
            <input
              required
              type="password"
              autoComplete="off"
              placeholder="Paste token"
              value={token}
              onChange={(e) => secret(e.target.value)}
            />
          </label>
          <p>
            <LockKeyhole /> Sent only to {provider}. Forgotten on disconnect or {state.remember?'tab close':'reload'}. No analytics. Files are sent only
            after you confirm a push.
          </p>
          <button className="primary" disabled={!!busy}>
            Connect to {provider}
          </button>
        </form>
      )}
      {modal === "Account" && (
        <>
          {hosts.map((p) => (
            <div key={p} className="flex justify-between items-center gap-2">
              <span>
                <Mark name={p} /> {p} {accounts[p]?.user}
              </span>
              {accounts[p] ? (
                <button
                  className="outlineBtn"
                  onClick={() => {
                    const next = { ...accounts };
                    delete next[p];
                    login(next);
                    setRepos([]);
                    setBranches([]);
                    open();
                  }}
                >
                  <Unplug />
                  Disconnect
                </button>
              ) : (
                <button className="outlineBtn" onClick={() => connect(p)}>
                  Connect
                </button>
              )}
            </div>
          ))}
        </>
      )}
    </>
  );
}
