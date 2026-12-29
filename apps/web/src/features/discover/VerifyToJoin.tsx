import { VerifyFirst, type Standing } from "@/shared/ui/VerifyFirst";
import { SmallDialog } from "./SmallDialog";

/** S17: why someone can't join yet, and the way to verify and come back. Loaded when it opens. */
export default function VerifyToJoin({
  standing,
  next,
  onClose,
}: {
  standing: Exclude<Standing, "verified">;
  /** The activity's page. */
  next: string;
  onClose: () => void;
}) {
  return (
    <SmallDialog
      label="Joining"
      closeLabel={standing === "unverified" ? "Not now" : "Keep browsing"}
      onClose={onClose}
    >
      <VerifyFirst standing={standing} next={next} level={2} />
    </SmallDialog>
  );
}
