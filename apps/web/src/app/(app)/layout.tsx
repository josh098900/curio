import { ShellIfSignedIn } from "../frame";

/**
 * Pages with the tab bar and top bar for someone signed in. A signed-in page without them (S07,
 * S08, S18, S32…) lives outside this group, under a layout of its own.
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <ShellIfSignedIn>{children}</ShellIfSignedIn>;
}
