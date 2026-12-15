import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, put } from "@vercel/blob";
import sharp, { type Metadata } from "sharp";
import { randomToken } from "./crypto";

const LOCAL_ROOT = path.join(process.cwd(), "uploads");
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_EDGE = 1600;

export class UploadError extends Error {}

const blobEnabled = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

// Every upload is decoded and re-encoded: anything that is not really an image fails here,
// and EXIF (location, device) and appended payloads do not survive.
export async function storeImage(file: File, folder: string) {
  if (file.size === 0) throw new UploadError("That file is empty.");
  if (file.size > MAX_BYTES) throw new UploadError("Images have to be under 8 MB.");

  const input = Buffer.from(await file.arrayBuffer());
  let meta: Metadata;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new UploadError("That file is not an image we can read.");
  }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
    throw new UploadError("Use JPG, PNG or WebP images.");
  }
  if ((meta.width ?? 0) > 8000 || (meta.height ?? 0) > 8000) throw new UploadError("That image is too large.");

  const { data, info } = await sharp(input, { limitInputPixels: 8000 * 8000 })
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });

  const key = `${folder}/${randomToken(12)}.webp`;
  if (blobEnabled()) {
    const blob = await put(key, data, { access: "public", contentType: "image/webp", addRandomSuffix: false });
    return { key: blob.url, width: info.width, height: info.height };
  }
  const target = path.join(LOCAL_ROOT, key);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, data);
  return { key, width: info.width, height: info.height };
}

export function imageUrl(key: string) {
  return key.startsWith("https://") ? key : `/media/${key}`;
}

export async function removeImage(key: string) {
  if (key.startsWith("https://")) {
    if (blobEnabled()) await del(key);
    return;
  }
  await unlink(localPath(key) ?? "").catch(() => {});
}

export function localPath(key: string) {
  const target = path.resolve(LOCAL_ROOT, key);
  return target.startsWith(LOCAL_ROOT + path.sep) ? target : null;
}

export async function readLocal(key: string) {
  const target = localPath(key);
  return target ? readFile(target) : null;
}
