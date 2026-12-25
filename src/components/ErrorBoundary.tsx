import { Component, type ErrorInfo, type ReactNode } from "react";
import { Copy, RotateCw, ShieldAlert } from "lucide-react";
import { reportError } from "../lib/report";

interface Props {
  children: ReactNode;
  /** Label used in telemetry and in the fallback headline ("chat", "sidebar"). */
  scope?: string;
  /** Render a compact inline fallback instead of a full-screen one. */
  compact?: boolean;
}

interface State {
  hasError: boolean;
  message: string;
}

/**
 * Catches render failures. Previously this lived only at the root, so a single
 * bad message payload blanked the whole application; `scope` + `compact` let the
 * shell wrap independent panels instead.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "An unexpected UI error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, {
      scope: this.props.scope ?? "app",
      componentStack: info.componentStack?.slice(0, 2000) ?? "",
    });
  }

  private reset = () => this.setState({ hasError: false, message: "" });

  private copyDetails = () => {
    void navigator.clipboard
      ?.writeText(`${this.state.message}\n\n${location.href}\n${navigator.userAgent}`)
      .catch(() => {});
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    if (this.props.compact) {
      return (
        <div
          role="alert"
          className="m-3 flex flex-col items-center gap-2 rounded-2xl border border-rose-400/25 bg-rose-500/10 px-4 py-6 text-center"
        >
          <ShieldAlert className="h-6 w-6 text-rose-300" aria-hidden="true" />
          <p className="text-[13px] font-medium text-white">This panel hit an error</p>
          <p className="max-w-xs break-words text-[12px] text-slate-400">{this.state.message}</p>
          <button type="button" onClick={this.reset} className="btn-ghost mt-1 px-3 py-1.5 text-[12px]">
            <RotateCw className="h-3.5 w-3.5" /> Try again
          </button>
        </div>
      );
    }

    return (
      <div className="grid h-full w-full place-items-center bg-luma-ink px-6 text-center text-slate-100">
        <div className="glass-panel max-w-md rounded-3xl p-6">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-300" aria-hidden="true" />
          <h1 className="mt-4 text-lg font-semibold text-white">Something went wrong</h1>
          <p className="mt-2 break-words text-[13px] leading-relaxed text-slate-400">
            {this.state.message}
          </p>
          <div className="mt-5 flex gap-2">
            <button type="button" onClick={this.copyDetails} className="btn-ghost flex-1 py-2.5 text-[13px]">
              <Copy className="h-4 w-4" /> Copy details
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary flex-1 py-2.5 text-[13px]"
            >
              <RotateCw className="h-4 w-4" /> Reload Luma
            </button>
          </div>
        </div>
      </div>
    );
  }
}
