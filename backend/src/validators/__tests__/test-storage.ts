import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { StorageService } from "../../services/storage.service.js";

function createMockSupabaseClient(options: { missingBucketInitially?: boolean } = {}) {
  const buckets = new Map<string, { public: boolean }>();
  const objects = new Map<string, { buffer: Buffer; contentType?: string }>();

  if (!options.missingBucketInitially) {
    buckets.set("private-documents", { public: false });
  }

  const client = {
    storage: {
      createBucket: async (name: string, opts: { public: boolean }) => {
        buckets.set(name, { public: opts.public });
        return { data: { name }, error: null };
      },
      from: (bucket: string) => ({
        upload: async (
          key: string,
          buffer: Buffer,
          opts?: { contentType?: string }
        ) => {
          if (!buckets.has(bucket)) {
            return { data: null, error: { message: "Bucket not found", statusCode: "404" } };
          }
          objects.set(`${bucket}/${key}`, {
            buffer: Buffer.from(buffer),
            contentType: opts?.contentType,
          });
          return { data: { path: key }, error: null };
        },
        download: async (key: string) => {
          const item = objects.get(`${bucket}/${key}`);
          if (!item) {
            return {
              data: null,
              error: { message: "Object not found", statusCode: "404" },
            };
          }
          return {
            data: new Blob([new Uint8Array(item.buffer)], {
              type: item.contentType || "application/octet-stream",
            }),
            error: null,
          };
        },
        remove: async (keys: string[]) => {
          const removed: Array<{ name: string }> = [];
          for (const key of keys) {
            if (objects.delete(`${bucket}/${key}`)) {
              removed.push({ name: key });
            }
          }
          return { data: removed, error: null };
        },
      }),
    },
  };

  return {
    client: client as unknown as SupabaseClient,
    buckets,
    objects,
  };
}

async function testStorageService() {
  console.log("=== Testing Storage Service ===");

  // 1. Test local disk storage
  const testStorageDir = path.resolve(process.cwd(), "storage/test_storage");
  const localStorage = new StorageService(testStorageDir);
  assert.equal(localStorage.getProvider(), "local");

  const mockRequestId = "req-test-1234";
  const mockFilename = "aadhaar_card.pdf";
  const mockBuffer = Buffer.from("Test PDF file content for Cyber Cafe system");

  const { privateStorageKey, absolutePath } = await localStorage.saveBuffer(
    mockRequestId,
    mockFilename,
    mockBuffer,
    "application/pdf"
  );

  assert.ok(privateStorageKey.startsWith(mockRequestId));
  assert.ok(fs.existsSync(absolutePath));
  assert.equal(localStorage.fileExists(privateStorageKey), true);

  const localRead = await localStorage.readBuffer(privateStorageKey);
  assert.equal(localRead?.toString("utf8"), "Test PDF file content for Cyber Cafe system");

  const deleteResult = await localStorage.deleteFile(privateStorageKey);
  assert.equal(deleteResult, true);
  assert.equal(localStorage.fileExists(privateStorageKey), false);
  assert.equal(await localStorage.readBuffer(privateStorageKey), null);

  if (fs.existsSync(testStorageDir)) {
    fs.rmSync(testStorageDir, { recursive: true, force: true });
  }
  console.log("Local storage checks: PASS");

  // 2. Test Supabase Storage mode (including auto-creating missing private bucket)
  const mockSupa = createMockSupabaseClient({ missingBucketInitially: true });
  const supabaseStorage = new StorageService({
    supabaseClient: mockSupa.client,
    supabaseBucket: "private-documents",
  });
  assert.equal(supabaseStorage.getProvider(), "supabase");

  const savedSupa = await supabaseStorage.saveBuffer(
    "req-supa-5678",
    "photo.jpg",
    mockBuffer,
    "image/jpeg"
  );
  assert.equal(mockSupa.buckets.get("private-documents")?.public, false);
  assert.ok(savedSupa.absolutePath.startsWith("supabase://private-documents/"));

  const supaRead = await supabaseStorage.readBuffer(savedSupa.privateStorageKey);
  assert.equal(supaRead?.toString("utf8"), "Test PDF file content for Cyber Cafe system");

  const supaDelete = await supabaseStorage.deleteFile(savedSupa.privateStorageKey);
  assert.equal(supaDelete, true);
  assert.equal(await supabaseStorage.readBuffer(savedSupa.privateStorageKey), null);
  console.log("Supabase storage checks: PASS");
}

testStorageService().catch((err) => {
  console.error(err);
  process.exit(1);
});
