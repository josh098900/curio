import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/shared/ui/Button";
import styles from "./SmallDialog.module.css";

/** A question or a message in the middle of the screen, open for as long as it's rendered. */
export function SmallDialog({
  label,
  closeLabel,
  onClose,
  children,
}: {
  label: string;
  /** The button that closes it and changes nothing. */
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onClose={onClose}
      // Escape would close what it was opened from too, such as the map's sheet.
      onKeyDown={(event) => event.stopPropagation()}
      className={styles.dialog}
    >
      {children}
      <Button variant="text" onClick={() => dialog.current?.close()}>
        {closeLabel}
      </Button>
    </dialog>
  );
}
