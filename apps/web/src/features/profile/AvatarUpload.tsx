"use client";

import { checkPhoto, photoMessage } from "@curio/contracts";
import { IconCamera } from "@tabler/icons-react";
import { useState } from "react";
import { Avatar } from "@/shared/ui/Avatar";
import { Button } from "@/shared/ui/Button";
import { Optional, useDescribed } from "@/shared/ui/fields";
import { reencode } from "./reencode";
import styles from "./AvatarUpload.module.css";

/** The photo a form saves: the one the profile has, a new one, or none. */
export type PhotoChoice =
  | { kind: "keep" }
  | { kind: "none" }
  | { kind: "new"; photo: Blob; preview: string };

/**
 * The profile photo (S07, S32): JPEG, PNG or WebP up to 2 MB, judged by the file's contents, not
 * its name (UT-VAL-17), then drawn again as a JPEG, which drops its metadata. The file input is
 * hidden behind its "Choose a photo" label, which shows its focus.
 */
export function AvatarUpload({
  current,
  name,
  choice,
  onChoose,
  error,
}: {
  /** The profile's photo, its `avatar_path`, or null. */
  current: string | null;
  name: string;
  choice: PhotoChoice;
  onChoose: (choice: PhotoChoice) => void;
  /** The server's refusal, if the upload was refused. */
  error?: string;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const shown = problem ?? error;
  const { id, control, messages } = useDescribed({
    hint: "JPEG, PNG or WebP, up to 2 MB.",
    error: shown,
  });

  function remove() {
    setProblem(null);
    onChoose({ kind: "none" });
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    const verdict = await checkPhoto(file);
    if ("rule" in verdict)
      return setProblem(photoMessage(verdict.rule, file.size));
    const photo = await reencode(file);
    if (!photo) return setProblem(photoMessage("wrong_type", file.size));
    setProblem(null);
    onChoose({ kind: "new", photo, preview: URL.createObjectURL(photo) });
  }

  const showing =
    choice.kind === "new" || (choice.kind === "keep" && current !== null);
  return (
    <div className={styles.field}>
      <div className={styles.photo}>
        {choice.kind === "new" ? (
          // A blob: address the browser made, which next/image can't load.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={choice.preview} alt="" className={styles.square} />
        ) : showing ? (
          <Avatar photo={current} name={name} size="large" />
        ) : (
          <span
            aria-hidden="true"
            className={`${styles.square} ${styles.empty} ${shown ? styles.refused : ""}`}
          >
            <IconCamera />
          </span>
        )}
        <div className={styles.controls}>
          <label htmlFor={id} className={styles.label}>
            Photo
            <Optional />
          </label>
          <input
            {...control}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className={`visually-hidden ${styles.input}`}
            onChange={(event) => {
              choose(event.target.files?.[0]);
              // Emptied, or choosing the same file again would be no change.
              event.target.value = "";
            }}
          />
          <label htmlFor={id} className={styles.choose}>
            Choose a photo
          </label>
          {showing && (
            <Button variant="text" onClick={remove}>
              Remove photo
            </Button>
          )}
        </div>
      </div>
      {messages}
    </div>
  );
}
