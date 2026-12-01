/** The longest side of a stored photo, in pixels. */
const LONGEST_SIDE = 1024;

/**
 * A photo drawn again as a JPEG, at most 1,024 pixels on its longest side, which leaves behind
 * everything in the file but the picture, its location and camera details among them (open
 * question 27). Null when the browser can't read it as a picture.
 */
export async function reencode(photo: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(photo);
    const scale = Math.min(
      1,
      LONGEST_SIDE / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")
      ?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
  } catch {
    return null;
  }
}
