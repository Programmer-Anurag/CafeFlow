import multer from "multer";

// Maximum upload ceiling for any single file (10MB)
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;

const memoryStorage = multer.memoryStorage();

export const upload = multer({
  storage: memoryStorage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
});
