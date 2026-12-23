import path from "node:path";
import type { RequestHandler } from "express";
import multer from "multer";
import { ApiError } from "../../utils/apiError";
import {
  ALLOWED_FILE_TYPES,
  MAX_FILE_SIZE_BYTES,
} from "./attachment.constants";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: 1, fields: 5 },
  fileFilter: (_req, file, accept) => {
    const extension = path.extname(file.originalname).toLowerCase();
    const allowed = ALLOWED_FILE_TYPES[file.mimetype];
    if (!allowed || !allowed.includes(extension)) {
      return accept(
        new ApiError(
          415,
          "UNSUPPORTED_FILE_TYPE",
          `File type ${file.mimetype} (${extension || "no extension"}) is not allowed`,
        ),
      );
    }
    accept(null, true);
  },
}).single("file");

// Wrap multer so its errors become ApiErrors with the standard response shape.
export const uploadSingleFile: RequestHandler = (req, res, next) => {
  upload(req, res, (error: unknown) => {
    if (!error) {
      if (!req.file)
        return next(
          new ApiError(
            400,
            "FILE_REQUIRED",
            'Send the file in a multipart field named "file"',
          ),
        );
      return next();
    }
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return next(
          new ApiError(
            413,
            "FILE_TOO_LARGE",
            `File exceeds the ${MAX_FILE_SIZE_BYTES / 1024 / 1024} MB limit`,
          ),
        );
      }
      return next(new ApiError(400, "INVALID_UPLOAD", error.message));
    }
    next(error);
  });
};
