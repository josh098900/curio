"use client";

import {
  checkText,
  countCharacters,
  FIELD_RULE_MESSAGES,
  MEETING_NOTE,
} from "@curio/contracts";
import { useState } from "react";
import { PinPicker } from "@/shared/places/PinPicker";
import { Optional, TextArea } from "@/shared/ui/fields";
import type { MeetingPoint } from "./activityDraft";

/** S25: where people meet, with a note for those going. Loaded when it's opened, as its map is. */
export default function MeetingPointPicker({
  current,
  onUse,
  onClose,
}: {
  current: MeetingPoint | null;
  onUse: (meetingPoint: MeetingPoint) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState(current?.note ?? "");
  const noteVerdict = checkText(note, MEETING_NOTE);
  const noteError =
    "rule" in noteVerdict ? FIELD_RULE_MESSAGES[noteVerdict.rule] : undefined;
  return (
    <PinPicker
      title="Meeting point"
      marks="the meeting point"
      seenBy="people who join see it"
      current={current?.point ?? null}
      disabled={Boolean(noteError)}
      onUse={(place) => onUse({ ...place, note })}
      onClose={onClose}
    >
      <TextArea
        label={
          <>
            Note for people going
            <Optional />
          </>
        }
        hint={`${countCharacters(note)} of ${MEETING_NOTE.max} characters. Only people who join will see this.`}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        error={noteError}
      />
    </PinPicker>
  );
}
