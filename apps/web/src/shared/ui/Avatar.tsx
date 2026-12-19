import styles from "./Avatar.module.css";

/**
 * A person's photo, by its path, from /avatars/<path>, which shows it only to those the access
 * rules allow, or their initial when they have none. Square, in a pixel frame. It sits beside the
 * name, so it's decorative.
 */
export function Avatar({
  photo,
  name,
  size = "small",
}: {
  /** The profile's `avatar_path`, such as `<id>/avatar-2`. */
  photo: string | null;
  name: string;
  size?: "small" | "large";
}) {
  const className = `${styles.avatar} ${styles[size]}`;
  if (!photo)
    return (
      <span aria-hidden="true" className={className}>
        {Array.from(name.trim())[0]?.toUpperCase()}
      </span>
    );
  // A plain img: Next's image optimiser would fetch the photo without the viewer's session.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/avatars/${photo}`} alt="" className={className} />;
}
