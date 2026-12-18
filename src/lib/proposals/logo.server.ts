import "server-only";
import { fetchPublicBytes } from "./research.server";

/**
 * Is this logo light (white or nearly) so it would vanish on a white page? Reads the image's own
 * pixels (SVG and PNG, JPG, WebP; transparent areas ignored). Null when it cannot be read.
 */
export async function isLightLogo(logoUrl: string | null): Promise<boolean | null> {
  if (!logoUrl) return null;
  try {
    let bytes: Buffer | null;
    const data = logoUrl.match(/^data:image\/[a-z+]+;base64,(.+)$/);
    if (data) bytes = Buffer.from(data[1]!, "base64");
    else bytes = (await fetchPublicBytes(logoUrl, /image\//i, 800_000))?.body ?? null;
    if (!bytes) return null;
    const { default: sharp } = await import("sharp");
    const { data: pixels, info } = await sharp(bytes).resize(64, 64, { fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let sum = 0;
    let count = 0;
    for (let at = 0; at < pixels.length; at += info.channels) {
      if (pixels[at + 3]! < 40) continue;
      sum += (0.2126 * pixels[at]! + 0.7152 * pixels[at + 1]! + 0.0722 * pixels[at + 2]!) / 255;
      count += 1;
    }
    return count > 20 ? sum / count > 0.82 : null;
  } catch {
    return null;
  }
}
