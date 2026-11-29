import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State { readonly error: Error | null }

/**
 * Keeps one broken page from blanking the whole app: shows a short message with a way back
 * instead. Reset by changing `resetKey` (the current path), so navigating away recovers.
 */
export class ErrorBoundary extends Component<{ readonly children: ReactNode; readonly resetKey?: string }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Page crashed', error, info.componentStack);
  }

  override componentDidUpdate(prev: { readonly resetKey?: string }): void {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card" role="alert" style={{ maxWidth: 520 }}>
        <h2>Something went wrong on this page</h2>
        <p className="muted">Your data is safe. Reload the page, or go to another page and come back.</p>
        <div className="row">
          <button className="btn primary" onClick={() => window.location.reload()}>Reload</button>
          <a className="btn" href="/">Dashboard</a>
        </div>
      </div>
    );
  }
}
