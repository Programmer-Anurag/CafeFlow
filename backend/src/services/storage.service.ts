import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const DEFAULT_STORAGE_PATH = path.resolve(
  process.cwd(),
  process.env.STORAGE_PATH || "storage/private"
);

export class StorageService {
  private baseDir: string;

  constructor(baseDir: string = DEFAULT_STORAGE_PATH) {
    this.baseDir = baseDir;
    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
  }

  /**
   * Generates a unique, sanitized storage key for a file.
   */
  generateStorageKey(requestId: string, originalFilename: string): string {
    const ext = path.extname(originalFilename).toLowerCase();
    const randomHex = crypto.randomBytes(16).toString("hex");
    const sanitizedRequestId = requestId.replace(/[^a-zA-Z0-9_-]/g, "");
    return `${sanitizedRequestId}/${Date.now()}-${randomHex}${ext}`;
  }

  /**
   * Resolves the full filesystem path for a privateStorageKey.
   */
  getFilePath(privateStorageKey: string): string {
    // Prevent path traversal
    const safeKey = path.normalize(privateStorageKey).replace(/^(\.\.(\/|\\|$))+/, "");
    return path.join(this.baseDir, safeKey);
  }

  /**
   * Saves a file buffer to private disk storage.
   */
  async saveBuffer(
    requestId: string,
    originalFilename: string,
    buffer: Buffer
  ): Promise<{ privateStorageKey: string; absolutePath: string }> {
    const privateStorageKey = this.generateStorageKey(requestId, originalFilename);
    const absolutePath = this.getFilePath(privateStorageKey);
    const dir = path.dirname(absolutePath);

    if (!fs.existsSync(dir)) {
      await fs.promises.mkdir(dir, { recursive: true });
    }

    await fs.promises.writeFile(absolutePath, buffer);
    return { privateStorageKey, absolutePath };
  }

  /**
   * Deletes a file from storage if it exists.
   */
  async deleteFile(privateStorageKey: string): Promise<boolean> {
    const absolutePath = this.getFilePath(privateStorageKey);
    try {
      if (fs.existsSync(absolutePath)) {
        await fs.promises.unlink(absolutePath);
        return true;
      }
      return false;
    } catch (error) {
      console.error("[StorageService] Error deleting file:", error);
      return false;
    }
  }

  /**
   * Checks if a file exists on disk.
   */
  fileExists(privateStorageKey: string): boolean {
    const absolutePath = this.getFilePath(privateStorageKey);
    return fs.existsSync(absolutePath);
  }
}

export const storageService = new StorageService();
