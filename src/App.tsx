import { Component, type ReactNode } from "react";
import { AppShell } from "./ui/AppShell";
import { useWorkspace } from "./state/useWorkspace";

class ErrorBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="max-w-sm py-24">
        <h1>Something went wrong</h1>
        <p className="my-5">Reload GitLift to reopen the last saved draft.</p>
        <button className="primary" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    ) : (
      this.props.children
    );
  }
}
function Workspace() {
  return <AppShell state={useWorkspace()} />;
}
export default function App() {
  return (
    <ErrorBoundary>
      <Workspace />
    </ErrorBoundary>
  );
}
