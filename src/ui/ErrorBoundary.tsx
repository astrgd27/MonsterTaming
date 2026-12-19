import { Component, type ReactNode } from "react";

/**
 * Catches a screen that fails to render or load (for example a tab's chunk that went missing after
 * a new build was deployed), so one broken screen never blanks the whole game.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="error" role="alert">
        <p>This screen couldn't load. Your game is safe and still running.</p>
        <div className="row small">
          <button type="button" onClick={() => this.setState({ failed: false })}>Try again</button>
          <button type="button" onClick={() => window.location.reload()}>Reload the page</button>
        </div>
      </div>
    );
  }
}
