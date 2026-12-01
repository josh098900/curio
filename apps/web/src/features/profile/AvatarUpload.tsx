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
 * its name (UT-VAL-17), then drawn again as a JPEG, which drops its metadata (open question 27).
 * The file input is hidden behind its "Choose a photo" label, which shows its focus.
 */
export function AvatarUpload({
  userId,
  name,
  hasPhoto,
  choice,
  onChoose,
  error,
}: {
  userId: string;
  name: string;
  hasPhoto: boolean;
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

  async function choose(file: File | undefined) {
    if (!file) return;
    const verdict = checkPhoto(
      file.size,
      new Uint8Array(await file.slice(0, 12).arrayBuffer()),
    );
    if ("rule" in verdict)
      return setProblem(photoMessage(verdict.rule, file.size));
    const photo = await reencode(file);
    if (!photo) return setProblem(photoMessage("wrong_type", file.size));
    setProblem(null);
    onChoose({ kind: "new", photo, preview: URL.createObjectURL(photo) });
  }

  const showing = choice.kind === "new" || (choice.kind === "keep" && hasPhoto);
  return (
    <div className={styles.field}>
      <div className={styles.photo}>
        {choice.kind === "new" ? (
          // A blob: address the browser made, which next/image can't load.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={choice.preview} alt="" className={styles.circle} />
        ) : showing ? (
          <Avatar userId={userId} name={name} hasPhoto size="large" />
        ) : (
          <span
            aria-hidden="true"
            className={`${styles.circle} ${styles.empty} ${shown ? styles.refused : ""}`}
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
            onChange={(event) => choose(event.target.files?.[0])}
          />
          <label htmlFor={id} className={styles.choose}>
            Choose a photo
          </label>
          {showing && (
            <Button variant="text" onClick={() => onChoose({ kind: "none" })}>
              Remove photo
            </Button>
          )}
        </div>
      </div>
      {messages}
    </div>
  );
}
