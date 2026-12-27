import { Component, type ReactNode } from "react";

/** Stands in for Next's own, which takes a redirect that an action throws and leaves the page. */
export class RedirectBoundary extends Component<{ children: ReactNode }> {
  state = { leaving: false };
  static getDerivedStateFromError = () => ({ leaving: true });
  render = () => (this.state.leaving ? "Leaving" : this.props.children);
}
