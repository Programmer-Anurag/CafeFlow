import { StorageService } from "../../services/storage.service.js";
import path from "node:path";
import fs from "node:fs";

async function testStorageService() {
  console.log("=== Testing Storage Service ===");

  const testStorageDir = path.resolve(process.cwd(), "storage/test_storage");
  const storage = new StorageService(testStorageDir);

  const mockRequestId = "req-test-1234";
  const mockFilename = "aadhaar_card.pdf";
  const mockBuffer = Buffer.from("Test PDF file content for Cyber Cafe system");

  // 1. Test saveBuffer
  const { privateStorageKey, absolutePath } = await storage.saveBuffer(
    mockRequestId,
    mockFilename,
    mockBuffer
  );

  console.log("Storage key generated:", privateStorageKey.startsWith(mockRequestId) ? "PASS" : "FAIL");
  console.log("File exists on disk:", fs.existsSync(absolutePath) ? "PASS" : "FAIL");
  console.log("StorageService.fileExists check:", storage.fileExists(privateStorageKey) ? "PASS" : "FAIL");

  // Verify content
  const content = fs.readFileSync(absolutePath, "utf8");
  console.log("File content matches buffer:", content === "Test PDF file content for Cyber Cafe system" ? "PASS" : "FAIL");

  // 2. Test deleteFile
  const deleteResult = await storage.deleteFile(privateStorageKey);
  console.log("Delete file success:", deleteResult ? "PASS" : "FAIL");
  console.log("File no longer exists on disk:", !storage.fileExists(privateStorageKey) ? "PASS" : "FAIL");

  // Clean up test directory
  if (fs.existsSync(testStorageDir)) {
    fs.rmSync(testStorageDir, { recursive: true, force: true });
  }
}

testStorageService().catch(console.error);
