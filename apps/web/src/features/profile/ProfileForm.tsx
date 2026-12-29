"use client";

import {
  BIO,
  DISPLAY_NAME,
  FIELD_RULE_MESSAGES,
  MAX_LANGUAGES,
  PROFILE_MESSAGES,
} from "@curio/contracts";
import { IconX } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import type { ActionFailure } from "@/server/action";
import type { MyProfile } from "@/server/profile";
import { answerOf } from "@/shared/answer";
import type { Named } from "@/shared/names";
import { Banner } from "@/shared/ui/Banner";
import { Button } from "@/shared/ui/Button";
import {
  Optional,
  Select,
  TextArea,
  TextField,
  useDescribed,
} from "@/shared/ui/fields";
import { saveProfile, uploadPhoto } from "./actions";
import { AvatarUpload, type PhotoChoice } from "./AvatarUpload";
import styles from "./ProfileForm.module.css";

/**
 * What a person writes about themselves (FR-ACC-03): S07's fields, and S32's with the bio. A new
 * photo is uploaded first, into whichever of the person's two photo names isn't current, then
 * saveProfile stores its path with the rest, one call each, which makes it the one others see.
 */
export function ProfileForm({
  profile,
  countries,
  languages,
  withBio = false,
  submitLabel,
  next,
}: {
  profile: MyProfile;
  countries: Named[];
  languages: Named[];
  withBio?: boolean;
  submitLabel: string;
  /** Where to go once saved. */
  next: string;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState(profile.displayName ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [homeCountry, setHomeCountry] = useState(profile.homeCountry ?? "");
  const [chosen, setChosen] = useState(profile.languages);
  const [photo, setPhoto] = useState<PhotoChoice>({ kind: "keep" });
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [pending, startTransition] = useTransition();
  const nameOf = (code: string) =>
    languages.find((language) => language.code === code)?.name ?? code;
  const languagesField = useDescribed({
    hint: `Up to ${MAX_LANGUAGES}.`,
    error: failure?.fields.languages,
  });

  function save(event: FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      let avatarPath = photo.kind === "keep" ? profile.avatarPath : null;
      if (photo.kind === "new") {
        const form = new FormData();
        form.set("photo", photo.photo, "avatar.jpg");
        if (profile.avatarPath) form.set("current", profile.avatarPath);
        const uploaded = await answerOf(uploadPhoto(form));
        if (!uploaded.ok) return setFailure(uploaded);
        avatarPath = uploaded.data.path;
      }
      const saved = await answerOf(
        saveProfile({
          displayName,
          bio: withBio ? bio : profile.bio,
          homeCountry,
          languages: chosen,
          avatarPath,
        }),
      );
      if (!saved.ok) return setFailure(saved);
      router.push(next);
    });
  }

  return (
    <form onSubmit={save} noValidate className={styles.form}>
      {failure && <Banner tone="error">{failure.message}</Banner>}
      <AvatarUpload
        current={profile.avatarPath}
        name={displayName}
        choice={photo}
        onChoose={setPhoto}
        error={failure?.fields.photo ?? failure?.fields.avatar_path}
      />
      <TextField
        label="Display name"
        hint={`${DISPLAY_NAME.min}–${DISPLAY_NAME.max} characters. A first name is enough.`}
        autoComplete="nickname"
        value={displayName}
        onChange={(event) => setDisplayName(event.target.value)}
        error={nameMessage(failure?.fields.display_name)}
      />
      {withBio && (
        <TextArea
          label={
            <>
              Bio
              <Optional />
            </>
          }
          hint={`Up to ${BIO.max} characters.`}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
          error={failure?.fields.bio}
        />
      )}
      <Select
        label={
          <>
            Home country
            <Optional />
          </>
        }
        value={homeCountry}
        onChange={(event) => setHomeCountry(event.target.value)}
        error={failure?.fields.home_country}
      >
        <option value="">Not given</option>
        {countries.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </Select>
      <div className={styles.field}>
        <label htmlFor={languagesField.id} className={styles.label}>
          Languages you speak
        </label>
        {chosen.length > 0 && (
          <ul className={styles.chosen}>
            {chosen.map((code) => (
              <li key={code}>
                <button
                  type="button"
                  aria-label={`Remove ${nameOf(code)}`}
                  className={styles.chip}
                  onClick={() => setChosen(chosen.filter((c) => c !== code))}
                >
                  {nameOf(code)}
                  <IconX aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <select
          {...languagesField.control}
          value=""
          disabled={chosen.length >= MAX_LANGUAGES}
          onChange={(event) =>
            event.target.value && setChosen([...chosen, event.target.value])
          }
          className={styles.add}
        >
          <option value="">+ Add language</option>
          {languages
            .filter(({ code }) => !chosen.includes(code))
            .map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
        </select>
        {languagesField.messages}
      </div>
      <div className={styles.actions}>
        <Button type="submit" wide disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** S07's own words for a refused name, except for hidden characters, which keep the rule's. */
function nameMessage(message: string | undefined): string | undefined {
  return message && message !== FIELD_RULE_MESSAGES.hidden_characters
    ? PROFILE_MESSAGES.display_name
    : message;
}
