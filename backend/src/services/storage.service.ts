import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_STORAGE_PATH = path.resolve(
  process.cwd(),
  process.env.STORAGE_PATH || "storage/private"
);

const DEFAULT_SUPABASE_BUCKET =
  process.env.SUPABASE_STORAGE_BUCKET?.trim() || "private-documents";

export interface StorageServiceOptions {
  baseDir?: string;
  supabaseClient?: SupabaseClient;
  supabaseBucket?: string;
}

export class StorageService {
  private readonly provider: "supabase" | "local";
  private readonly baseDir: string;
  private readonly supabase: SupabaseClient | null;
  private readonly bucket: string;

  constructor(baseDirOrOptions?: string | StorageServiceOptions) {
    const options: StorageServiceOptions =
      typeof baseDirOrOptions === "string"
        ? { baseDir: baseDirOrOptions }
        : baseDirOrOptions || {};

    this.baseDir = options.baseDir || DEFAULT_STORAGE_PATH;
    this.bucket = options.supabaseBucket?.trim() || DEFAULT_SUPABASE_BUCKET;

    const envUrl = process.env.SUPABASE_URL?.trim();
    const envServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

    if (options.supabaseClient) {
      this.provider = "supabase";
      this.supabase = options.supabaseClient;
    } else if (!options.baseDir && envUrl && envServiceKey) {
      this.provider = "supabase";
      this.supabase = createClient(envUrl, envServiceKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    } else {
      this.provider = "local";
      this.supabase = null;
      if (!fs.existsSync(this.baseDir)) {
        fs.mkdirSync(this.baseDir, { recursive: true });
      }
      if (!options.baseDir && process.env.NODE_ENV === "production") {
        console.warn(
          "[StorageService] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set. Falling back to local disk storage (ephemeral on Render free tier)."
        );
      }
    }
  }

  getProvider(): "supabase" | "local" {
    return this.provider;
  }

  /**
   * Generates a unique, sanitized storage key for a file.
   */
  generateStorageKey(requestId: string, originalFilename: string): string {
    const ext = path
      .extname(originalFilename)
      .replace(/[^a-zA-Z0-9.]/g, "")
      .toLowerCase();
    const randomHex = crypto.randomBytes(16).toString("hex");
    const sanitizedRequestId = requestId.replace(/[^a-zA-Z0-9_-]/g, "");
    return `${sanitizedRequestId}/${Date.now()}-${randomHex}${ext}`;
  }

  /**
   * Normalizes a storage key and strips path traversal segments.
   */
  private sanitizeStorageKey(privateStorageKey: string): string {
    const normalized = path.posix
      .normalize(privateStorageKey.replace(/\\/g, "/"))
      .replace(/^(\.\.(\/|$))+/, "")
      .replace(/^\/+/, "");

    if (!normalized || normalized === ".") {
      throw new Error("Invalid storage key.");
    }
    return normalized;
  }

  /**
   * Resolves the full local filesystem path for a privateStorageKey (local mode only).
   */
  getFilePath(privateStorageKey: string): string {
    const safeKey = this.sanitizeStorageKey(privateStorageKey);
    return path.join(this.baseDir, safeKey);
  }

  private isBucketNotFoundError(error: unknown): boolean {
    if (!error || typeof error !== "object") return false;
    const err = error as { message?: string; statusCode?: string | number; status?: number };
    const msg = (err.message || "").toLowerCase();
    return msg.includes("bucket not found");
  }

  private isObjectNotFoundError(error: unknown): boolean {
    if (!error || typeof error !== "object") return false;
    const err = error as { message?: string; statusCode?: string | number; status?: number };
    const status = String(err.statusCode ?? err.status ?? "");
    const msg = (err.message || "").toLowerCase();
    return (
      status === "404" ||
      status === "400" && msg.includes("not found") ||
      msg.includes("object not found") ||
      msg.includes("not found")
    );
  }

  /**
   * Saves a file buffer to private storage (Supabase private bucket or local disk).
   */
  async saveBuffer(
    requestId: string,
    originalFilename: string,
    buffer: Buffer,
    contentType: string = "application/octet-stream"
  ): Promise<{ privateStorageKey: string; absolutePath: string }> {
    const privateStorageKey = this.generateStorageKey(requestId, originalFilename);

    if (this.provider === "supabase" && this.supabase) {
      let { error } = await this.supabase.storage
        .from(this.bucket)
        .upload(privateStorageKey, buffer, {
          contentType,
          upsert: false,
        });

      // Auto-create the private bucket if it does not exist yet
      if (error && this.isBucketNotFoundError(error)) {
        const { error: bucketError } = await this.supabase.storage.createBucket(
          this.bucket,
          { public: false }
        );
        if (bucketError && !bucketError.message.toLowerCase().includes("already exists")) {
          throw new Error(`Supabase bucket creation failed: ${bucketError.message}`);
        }

        const retry = await this.supabase.storage
          .from(this.bucket)
          .upload(privateStorageKey, buffer, {
            contentType,
            upsert: false,
          });
        error = retry.error;
      }

      if (error) {
        throw new Error(`Supabase storage upload failed: ${error.message}`);
      }

      return {
        privateStorageKey,
        absolutePath: `supabase://${this.bucket}/${privateStorageKey}`,
      };
    }

    const absolutePath = this.getFilePath(privateStorageKey);
    const dir = path.dirname(absolutePath);

    if (!fs.existsSync(dir)) {
      await fs.promises.mkdir(dir, { recursive: true });
    }

    await fs.promises.writeFile(absolutePath, buffer);
    return { privateStorageKey, absolutePath };
  }

  /**
   * Reads a stored file into a Buffer, or returns null if the object does not exist.
   */
  async readBuffer(privateStorageKey: string): Promise<Buffer | null> {
    const safeKey = this.sanitizeStorageKey(privateStorageKey);

    if (this.provider === "supabase" && this.supabase) {
      const { data, error } = await this.supabase.storage
        .from(this.bucket)
        .download(safeKey);

      if (error) {
        if (this.isObjectNotFoundError(error)) {
          return null;
        }
        throw new Error(`Supabase storage download failed: ${error.message}`);
      }

      if (!data) {
        return null;
      }

      const arrayBuffer = await data.arrayBuffer();
      return Buffer.from(arrayBuffer);
    }

    const absolutePath = this.getFilePath(safeKey);
    if (!fs.existsSync(absolutePath)) {
      return null;
    }
    return fs.promises.readFile(absolutePath);
  }

  /**
   * Deletes a file from storage if it exists.
   */
  async deleteFile(privateStorageKey: string): Promise<boolean> {
    const safeKey = this.sanitizeStorageKey(privateStorageKey);

    if (this.provider === "supabase" && this.supabase) {
      try {
        const { data, error } = await this.supabase.storage
          .from(this.bucket)
          .remove([safeKey]);

        if (error) {
          console.error("[StorageService] Supabase delete error:", error.message);
          return false;
        }
        return Array.isArray(data) ? data.length > 0 : true;
      } catch (error) {
        console.error("[StorageService] Error deleting Supabase file:", error);
        return false;
      }
    }

    const absolutePath = this.getFilePath(safeKey);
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
   * Checks if a file exists on local disk (for local mode / legacy callers).
   */
  fileExists(privateStorageKey: string): boolean {
    if (this.provider === "supabase") {
      throw new Error("fileExists() is synchronous and only supported in local mode. Use readBuffer() instead.");
    }
    const absolutePath = this.getFilePath(privateStorageKey);
    return fs.existsSync(absolutePath);
  }
}

export const storageService = new StorageService();
