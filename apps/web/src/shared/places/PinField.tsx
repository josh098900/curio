import { IconMapPin } from "@tabler/icons-react";
import { useId, type ReactNode } from "react";
import { Button } from "../ui/Button";
import { useDescribed } from "../ui/fields";
import styles from "./PinField.module.css";

/** Whether a place has been pinned on the map, with the way to set or change it. */
export function PinField({
  label,
  hint,
  isSet,
  onOpen,
  error,
  children,
}: {
  label: string;
  hint: string;
  isSet: boolean;
  onOpen: () => void;
  error?: string;
  /** What was said about the place beside its pin. */
  children?: ReactNode;
}) {
  const labelId = useId();
  const { control, messages } = useDescribed({ hint, error });
  const name = label.toLowerCase();
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={control["aria-describedby"]}
      data-invalid={error ? true : undefined}
      className={styles.field}
    >
      <p id={labelId} className={styles.label}>
        {label}
      </p>
      <p>{isSet ? "Set on the map" : `No ${name} yet`}</p>
      {children}
      <Button
        variant="secondary"
        icon={<IconMapPin aria-hidden="true" />}
        onClick={onOpen}
      >
        {isSet ? `Change ${name}` : `Set ${name}`}
      </Button>
      {messages}
    </div>
  );
}
