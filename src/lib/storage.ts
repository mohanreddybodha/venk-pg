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

export async function verifyUploadedObject(storageKey: string): Promise<{
  exists: boolean;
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
    return {
      exists: true,
      contentType: head.ContentType,
      contentLength: head.ContentLength,
    };
  } catch {
    return { exists: false };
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
