import styles from "./Avatar.module.css";

/**
 * A person's photo, from /avatars/<id>, which shows it only to those the access rules allow, or
 * their initial when they have none. Round (brief §3). It sits beside the name, so it's decorative.
 */
export function Avatar({
  userId,
  name,
  hasPhoto,
  size = "small",
}: {
  userId: string;
  name: string;
  hasPhoto: boolean;
  size?: "small" | "large";
}) {
  const className = `${styles.avatar} ${styles[size]}`;
  if (!hasPhoto)
    return (
      <span aria-hidden="true" className={className}>
        {Array.from(name.trim())[0]?.toUpperCase()}
      </span>
    );
  // A plain img: Next's image optimiser would fetch the photo without the viewer's session.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/avatars/${userId}`} alt="" className={className} />;
}
