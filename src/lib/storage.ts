import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import config from "../config";

/**
 * File bytes live outside PostgreSQL (PRD 4.14). Two drivers:
 * - local (default): ./uploads, served only through the authenticated download route;
 * - cloudinary: set STORAGE_DRIVER=cloudinary and the CLOUDINARY_* variables.
 * fileUrl stores "local:<key>" or the Cloudinary secure URL.
 */
export interface IStoredFile {
  fileUrl: string;
}

const LOCAL_PREFIX = "local:";
const uploadRoot = path.resolve(
  process.cwd(),
  process.env.UPLOAD_DIR || "uploads",
);
const driver = (process.env.STORAGE_DRIVER || "local").toLowerCase();

if (driver === "cloudinary") {
  cloudinary.config({
    cloud_name: config.cloudinary_cloud_name,
    api_key: config.cloudinary_api_key,
    api_secret: config.cloudinary_secret_key,
    secure: true,
  });
}

// Keys are generated server-side; resolve and check to rule out path traversal.
const localPath = (key: string) => {
  const resolved = path.resolve(uploadRoot, key);
  if (!resolved.startsWith(uploadRoot + path.sep))
    throw new Error("Invalid storage key");
  return resolved;
};

export const saveFile = async (
  folder: string,
  file: { buffer: Buffer; originalname: string },
): Promise<IStoredFile> => {
  const extension = path.extname(file.originalname).toLowerCase();
  const name = `${randomUUID()}${extension}`;
  if (driver === "cloudinary") {
    const result = await new Promise<{ secure_url: string }>(
      (resolve, reject) => {
        cloudinary.uploader
          .upload_stream(
            {
              folder: `workspace/${folder}`,
              public_id: name.replace(extension, ""),
              resource_type: "auto",
            },
            (error, uploaded) =>
              error || !uploaded ? reject(error) : resolve(uploaded),
          )
          .end(file.buffer);
      },
    );
    return { fileUrl: result.secure_url };
  }
  const key = `${folder}/${name}`;
  await mkdir(path.dirname(localPath(key)), { recursive: true });
  await writeFile(localPath(key), file.buffer, { flag: "wx" });
  return { fileUrl: LOCAL_PREFIX + key };
};

export const isLocalFile = (fileUrl: string) =>
  fileUrl.startsWith(LOCAL_PREFIX);

export const openLocalFile = async (fileUrl: string) => {
  const filePath = localPath(fileUrl.slice(LOCAL_PREFIX.length));
  await stat(filePath);
  return createReadStream(filePath);
};

// Best effort: a missing file must not block deleting its metadata.
export const removeFile = async (fileUrl: string) => {
  try {
    if (isLocalFile(fileUrl)) {
      await rm(localPath(fileUrl.slice(LOCAL_PREFIX.length)), { force: true });
    } else if (driver === "cloudinary") {
      const match = fileUrl.match(
        /\/upload\/(?:v\d+\/)?(.+?)(?:\.[a-z0-9]+)?$/i,
      );
      if (match)
        await cloudinary.uploader.destroy(match[1], { invalidate: true });
    }
  } catch (error) {
    console.error("Failed to remove stored file:", error);
  }
};
