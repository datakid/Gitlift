import {
  Check,
  Monitor,
  Moon,
  Sun,
  Terminal,
  UserRoundPlus,
  Link2,
} from "lucide-react";
import { logo } from "./Icon";
import type { WorkspaceState } from "../state/useWorkspace";
export function Header({ state }: { state: WorkspaceState }) {
  const {
    open,
    theme,
    menuButton,
    menu,
    themes,
    style,
    toggle,
    accounts,
    connect,
    mod,
  } = state;
  const Theme = theme === "Dark" ? Moon : Sun;

  return (
    <>
      <header>
        <nav>
          <div className="brand">
            <img src={logo} alt="" />
            GitLift
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <button
              className="commands"
              onClick={() => open("Commands")}
              title="Commands"
            >
              <Terminal />
              <span>Commands</span>
              <kbd>{mod} K</kbd>
            </button>
            <div className="popup">
              <button
                aria-label="Theme"
                title={"Theme: " + theme}
                onClick={menuButton("theme")}
              >
                <Theme />
              </button>
              {menu === "theme" && (
                <aside>
                  {themes.map((t, i) => {
                    const Icon = [Monitor, Sun, Moon][i];
                    return (
                      <button
                        key={t}
                        onClick={() => {
                          style(t);
                          toggle("");
                        }}
                      >
                        <Icon />
                        {t}
                        {theme === t && <Check className="ml-auto" />}
                      </button>
                    );
                  })}
                </aside>
              )}
            </div>
            <i />
            <button
              className="black"
              onClick={() =>
                Object.keys(accounts).length ? open("Account") : connect()
              }
            >
              {Object.keys(accounts).length ? (
                <>
                  <Link2 />
                  {Object.keys(accounts).length === 2
                    ? "Accounts"
                    : Object.values(accounts)[0].user}
                </>
              ) : (
                <>
                  <UserRoundPlus />
                  Connect account
                </>
              )}
            </button>
          </div>
        </nav>
      </header>
    </>
  );
}
