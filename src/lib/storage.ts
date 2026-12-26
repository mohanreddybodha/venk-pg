import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "crypto";
import { requireEnv } from "@/lib/env";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB safety cap
const SIGNED_GET_TTL_SECONDS = 300; // 5 minutes
const SIGNED_PUT_TTL_SECONDS = 300; // 5 minutes

let cachedClient: S3Client | null = null;

function getStorageClient(): S3Client {
  if (cachedClient) return cachedClient;
  const endpoint = process.env.STORAGE_ENDPOINT || requireEnv("AWS_ENDPOINT_URL_S3");
  const region = process.env.STORAGE_REGION || process.env.AWS_REGION || "auto";
  const accessKeyId = process.env.STORAGE_ACCESS_KEY_ID || requireEnv("AWS_ACCESS_KEY_ID");
  const secretAccessKey =
    process.env.STORAGE_SECRET_ACCESS_KEY || requireEnv("AWS_SECRET_ACCESS_KEY");
  cachedClient = new S3Client({
    region,
    endpoint,
    forcePathStyle: true,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
  return cachedClient;
}

function getBucketName(): string {
  return process.env.STORAGE_BUCKET || "kyc-docs";
}

export function buildStorageKey(docKind: string, mimeType: "image/jpeg" | "image/png"): string {
  const ext = mimeType === "image/png" ? "png" : "jpg";
  return `stays/uploads/${docKind.toLowerCase()}-${randomUUID()}.${ext}`;
}

export function buildBannerStorageKey(mimeType: "image/jpeg" | "image/png"): string {
  const ext = mimeType === "image/png" ? "png" : "jpg";
  return `branding/banner-${randomUUID()}.${ext}`;
}

export async function createPresignedPutUrl(input: {
  storageKey: string;
  mimeType: "image/jpeg" | "image/png";
  sizeBytes: number;
}): Promise<string> {
  if (input.sizeBytes <= 0 || input.sizeBytes > MAX_UPLOAD_BYTES) {
    throw new Error("Invalid upload size.");
  }
  const bucket = getBucketName();
  const client = getStorageClient();
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: input.storageKey,
    ContentType: input.mimeType,
    ContentLength: input.sizeBytes,
  });
  return getSignedUrl(client, command, { expiresIn: SIGNED_PUT_TTL_SECONDS });
}

export async function createPresignedGetUrl(storageKey: string): Promise<string> {
  const bucket = getBucketName();
  const client = getStorageClient();
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: storageKey,
  });
  return getSignedUrl(client, command, { expiresIn: SIGNED_GET_TTL_SECONDS });
}

function isValidImageMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 3) return false;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return true;
  }
  return false;
}

export async function verifyUploadedObject(storageKey: string): Promise<{
  exists: boolean;
  validImage: boolean;
  contentType?: string;
  contentLength?: number;
}> {
  const bucket = getBucketName();
  const client = getStorageClient();
  try {
    const head = await client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: storageKey,
      }),
    );

    const contentLength = head.ContentLength ?? 0;
    const contentType = head.ContentType?.toLowerCase();
    const mimeAllowed =
      !contentType || contentType === "image/jpeg" || contentType === "image/png";
    const sizeAllowed = contentLength > 0 && contentLength <= MAX_UPLOAD_BYTES;

    if (!mimeAllowed || !sizeAllowed) {
      return { exists: true, validImage: false, contentType, contentLength };
    }

    // Verify real image magic bytes (prevents disguised HTML/SVG/scripts)
    const slice = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: storageKey,
        Range: "bytes=0-7",
      }),
    );
    const headerBytes = slice.Body ? await slice.Body.transformToByteArray() : new Uint8Array();
    const validImage = isValidImageMagicBytes(headerBytes);

    return {
      exists: true,
      validImage,
      contentType,
      contentLength,
    };
  } catch {
    return { exists: false, validImage: false };
  }
}

export async function deleteStorageObject(storageKey: string): Promise<void> {
  const bucket = getBucketName();
  const client = getStorageClient();
  await client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: storageKey,
    }),
  );
}

/**
 * Reads an image from the private bucket server-side for controlled streaming.
 */
export async function getStorageImageObject(storageKey: string): Promise<{
  bytes: Uint8Array;
  contentType: "image/jpeg" | "image/png";
} | null> {
  const bucket = getBucketName();
  const client = getStorageClient();
  try {
    const res = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: storageKey,
      }),
    );
    if (!res.Body) return null;
    const bytes = await res.Body.transformToByteArray();
    if (!isValidImageMagicBytes(bytes)) return null;
    const contentType: "image/jpeg" | "image/png" =
      bytes[0] === 0x89 && bytes[1] === 0x50 ? "image/png" : "image/jpeg";
    return { bytes, contentType };
  } catch {
    return null;
  }
}
