import { signOut } from "@/features/auth/actions";
import styles from "@/features/profile/ProfilePage.module.css";
import { signedInAddress } from "@/server/session";
import { SignOutButton } from "@/shared/shell/SignOutButton";

/**
 * Whose account this is, with a way out, shown before anything is saved to it (S07) or an ID is
 * checked for it (S18): a forwarded sign-in link could have signed in someone else (T17).
 */
export async function SignedInAs() {
  return (
    <p className={styles.signedIn}>
      <span>
        Signed in as <bdi>{await signedInAddress()}</bdi>.
      </span>
      <SignOutButton signOut={signOut} className={styles.signOut} />
    </p>
  );
}
