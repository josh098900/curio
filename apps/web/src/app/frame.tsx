import { unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";
import { signOut } from "@/features/auth/actions";
import { myProfile } from "@/server/profile";
import { currentUser } from "@/server/session";
import { AppShell } from "@/shared/shell/AppShell";
import { ProfileMenu } from "@/shared/shell/ProfileMenu";
import styles from "./frame.module.css";

/** A page without the shell: the main landmark, padded. */
export function PlainPage({ children }: { children: ReactNode }) {
  return (
    <main id="main" className={styles.main}>
      {children}
    </main>
  );
}

/**
 * The shell for someone signed in, a plain page for anyone else. The (app) group's layout uses it,
 * and so does the 404, which Next renders outside every group. If Auth can't answer, the page
 * still renders without the shell, and a page that needs the user shows S54 itself. Desktop's
 * profile menu needs the person's profile; without it, the shell still shows.
 */
export async function ShellIfSignedIn({ children }: { children: ReactNode }) {
  const user = await currentUser().catch(passedOn);
  if (!user) return <PlainPage>{children}</PlainPage>;
  const profile = await myProfile().catch(passedOn);
  return (
    <AppShell
      profileMenu={
        profile?.displayName && (
          <ProfileMenu
            userId={profile.id}
            name={profile.displayName}
            hasPhoto={profile.avatarPath !== null}
            signOut={signOut}
          />
        )
      }
    >
      {children}
    </AppShell>
  );
}

/** A failure the frame can do without, except Next's own redirects and not-found. */
function passedOn(error: unknown): null {
  unstable_rethrow(error);
  return null;
}
