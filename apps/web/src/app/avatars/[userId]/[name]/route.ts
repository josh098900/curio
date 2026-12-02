import { checkPhoto, PHOTO_NAMES } from "@curio/contracts";
import { photoOf } from "@/server/profile";

const USER_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Kept out of shared devices' caches, which outlive a sign-out. */
const NOT_STORED = { "Cache-Control": "private, no-store" };

/**
 * A profile photo, `/avatars/<id>/avatar` or `/avatars/<id>/avatar-2`, read with the viewer's own
 * session, so Storage's rules decide who sees it: anyone else only the profile's current photo
 * (spec §9; T18's plan). A GET that changes nothing. Served from Curio's own origin, so the file's
 * bytes are checked again, whatever type Storage was told, and only a JPEG, PNG or WebP is served,
 * as the type its bytes show.
 */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/avatars/[userId]/[name]">,
) {
  const { userId, name } = await params;
  const photo =
    USER_ID.test(userId) && PHOTO_NAMES.includes(name)
      ? await photoOf(`${userId}/${name}`)
      : null;
  const verdict = photo && (await checkPhoto(photo));
  if (!photo || !verdict || !("type" in verdict))
    return new Response(null, { status: 404, headers: NOT_STORED });
  return new Response(photo, {
    headers: { "Content-Type": verdict.type, ...NOT_STORED },
  });
}
