import multer from "multer";
import path from "path";
import fs from "fs";
import { setLogger } from "../logger/logs.js";
const logger = setLogger();

const baseUploadPath = "./uploads";
const logsPath = path.join(baseUploadPath, "logsFile");
const zipPath = path.join(baseUploadPath, "zipFile");
const mixedPath = path.join(baseUploadPath, "mixed");
const postDeployImages = path.join(baseUploadPath, "postdeployment");

[logsPath, zipPath, mixedPath, postDeployImages].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    logger.info(`[MULTER] Created directory: ${dir}`);
  } else {
    logger.info(`[MULTER] Directory already exists: ${dir}`);
  }
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    try {
      const ext = path.extname(file.originalname).toLowerCase();
      const name = file.originalname.toLowerCase();

      logger.info(`[MULTER] File extension detected: ${ext}`);
      const exts = path.extname(name).toLowerCase();

      // post deplyment file      
      if (file.fieldname === "postDeployImage") {
        const allowedImageExts = [".png", ".jpg", ".jpeg", ".webp"];
        const allowedImageMimes = [
          "image/png",
          "image/jpeg",
          "image/jpg",
          "image/webp",
        ];

        const isExtAllowed = allowedImageExts.includes(ext);
        const isMimeAllowed = allowedImageMimes.includes(file.mimetype);

        if (!isExtAllowed || !isMimeAllowed) {
          logger.error(
            `[MULTER] Rejected postDeployImage - invalid type: ${file.originalname} (mimetype: ${file.mimetype})`
          );
          const err = new Error(
            "Only image files (png, jpg, jpeg, webp) are allowed for post deployment images."
          );
          err.statusCode = 415;
          return cb(err, false);
        }

        logger.info(`[MULTER] postDeployImage validation passed: ${file.originalname}`);
        return cb(null, postDeployImages); 
      }

      // LOG FILE
      if (/\.log/i.test(name)) {
        logger.info(`[MULTER] Log file detected. Saving to: ${logsPath}`);
        return cb(null, logsPath);
      }

      // VIDEO FILE
      // VIDEO FILE
      if (/\.(mp4|avi|mov|mkv|wmv|flv|webm)$/i.test(ext)) {
        const videoFolder = `./uploads/videosFile/${Date.now()}-${Math.random()
          .toString(36)
          .slice(2)}`;

        fs.mkdir(videoFolder, { recursive: true }, (err) => {
          if (err) {
            logger.error(`[MULTER] Failed to create video directory: ${err.message}`);
            return cb(err, null);
          }
          file._videoFolder = videoFolder;
          logger.info(`[MULTER] Saving video to: ${videoFolder}`);
          return cb(null, videoFolder);
        });
        return;
      }

      // ZIP FILE
      if (/\.(zip)$/i.test(ext)) {
        logger.info(`[MULTER] ZIP file detected. Saving to: ${zipPath}`);
        return cb(null, zipPath);
      }


      // MIXED FILES
      if (/\.(pdf|json|png|jpg|jpeg|avi|text|txt)$/i.test(ext)) {
        logger.info(`[MULTER] Mixed file detected. Saving to: ${mixedPath}`);
        return cb(null, mixedPath);
      }

      logger.error(`[MULTER] Invalid file type received: ${file.originalname}`);
      return cb(new Error("Invalid file type"), null);
    } catch (error) {
      logger.error(`[MULTER] Destination Error: ${error.message}`);
      return cb(error, null);
    }
  },

  filename: (req, file, cb) => {
    try {
      const uniqueName = `${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}-${file.originalname}`;

      logger.info(`[MULTER] Generated filename for ${file.originalname}: ${uniqueName}`);

      cb(null, uniqueName);
    } catch (error) {
      console.log(error);

      logger.error(`[MULTER] Filename Generation Error: ${error.message}`);
      cb(error);
    }
  }
});

const fileFilter = (req, file, cb) => {
  logger.info(`[MULTER] Validating file type: ${file.originalname}`);

  const name = file.originalname.toLowerCase();

  if (/\.log/i.test(name)) {
    logger.info(`[MULTER] Log file validation passed: ${file.originalname}`);
    return cb(null, true);
  }

  // Other supported files
  if (/\.(mp4|avi|mov|mkv|wmv|flv|zip|pdf|json|png|jpg|jpeg|txt|text|webm)$/i.test(name)) {
    logger.info(`[MULTER] File validation passed: ${file.originalname}`);
    return cb(null, true);
  }

  logger.error(`[MULTER] Unsupported file type: ${file.originalname}`);

  const err = new Error("Unsupported file type");
  err.statusCode = 415;

  cb(err, false);
};

export const uploads = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024 * 1024,
    files: 20
  }
});