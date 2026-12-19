import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  S3Client,
  UploadPartCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  type CompletedPart,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getR2Config } from "@/server/env";
import { assertUploadedObjectMetadata } from "@/server/policy";

let client: S3Client | undefined;

function getClient(): S3Client {
  const config = getR2Config();
  client ??= new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    forcePathStyle: true,
  });
  return client;
}

export async function createMultipartUpload(input: { objectKey: string; contentType: string }): Promise<string> {
  const config = getR2Config();
  const result = await getClient().send(new CreateMultipartUploadCommand({
    Bucket: config.privateBucket,
    Key: input.objectKey,
    ContentType: input.contentType,
  }));
  if (!result.UploadId) throw new Error("R2 did not return a multipart upload identifier.");
  return result.UploadId;
}

export async function signUploadPart(input: {
  objectKey: string;
  uploadId: string;
  partNumber: number;
  expectedSizeBytes: number;
}) {
  const config = getR2Config();
  const url = await getSignedUrl(getClient(), new UploadPartCommand({
    Bucket: config.privateBucket,
    Key: input.objectKey,
    UploadId: input.uploadId,
    PartNumber: input.partNumber,
    ContentLength: input.expectedSizeBytes,
  }), { expiresIn: config.signedUrlTtlSeconds });
  return { url, expiresAt: new Date(Date.now() + config.signedUrlTtlSeconds * 1000).toISOString() };
}

export async function completeMultipartUpload(input: {
  objectKey: string;
  uploadId: string;
  parts: CompletedPart[];
  expectedSizeBytes: number;
  expectedContentType: string;
}): Promise<void> {
  const config = getR2Config();
  try {
    await getClient().send(new CompleteMultipartUploadCommand({
      Bucket: config.privateBucket,
      Key: input.objectKey,
      UploadId: input.uploadId,
      MultipartUpload: { Parts: input.parts },
    }));
  } catch (completionError) {
    let existingSize: number | undefined;
    let existingContentType: string | undefined;
    try {
      const existing = await getClient().send(new HeadObjectCommand({
        Bucket: config.privateBucket,
        Key: input.objectKey,
      }));
      existingSize = existing.ContentLength;
      existingContentType = existing.ContentType;
    } catch {
      throw completionError;
    }
    try {
      assertUploadedObjectMetadata(
        input.expectedSizeBytes,
        input.expectedContentType,
        existingSize,
        existingContentType,
      );
    } catch (error) {
      await deleteInvalidUpload(config.privateBucket, input.objectKey);
      throw error;
    }
    return;
  }

  const uploaded = await getClient().send(new HeadObjectCommand({
    Bucket: config.privateBucket,
    Key: input.objectKey,
  }));
  try {
    assertUploadedObjectMetadata(
      input.expectedSizeBytes,
      input.expectedContentType,
      uploaded.ContentLength,
      uploaded.ContentType,
    );
  } catch (error) {
    await deleteInvalidUpload(config.privateBucket, input.objectKey);
    throw error;
  }
}

async function deleteInvalidUpload(bucket: string, key: string): Promise<void> {
  try {
    await getClient().send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  } catch (error) {
    console.error("Unable to remove invalid uploaded media", { key, error });
  }
}

export async function deleteSubmissionObject(objectKey: string): Promise<void> {
  const config = getR2Config();
  await getClient().send(new DeleteObjectCommand({ Bucket: config.privateBucket, Key: objectKey }));
}

export async function abortMultipartUpload(input: { objectKey: string; uploadId: string }): Promise<void> {
  const config = getR2Config();
  await getClient().send(new AbortMultipartUploadCommand({
    Bucket: config.privateBucket, Key: input.objectKey, UploadId: input.uploadId,
  }));
}

export async function signPlaybackUrl(objectKey: string) {
  const config = getR2Config();
  const url = await getSignedUrl(getClient(), new GetObjectCommand({
    Bucket: config.privateBucket,
    Key: objectKey,
  }), { expiresIn: config.signedUrlTtlSeconds });
  return { url, expiresAt: new Date(Date.now() + config.signedUrlTtlSeconds * 1000).toISOString() };
}

export async function signPosterUpload(eventId: string, contentType: string) {
  const config = getR2Config();
  const extension = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
  const key = `posters/${eventId}/${crypto.randomUUID()}.${extension}`;
  const url = await getSignedUrl(getClient(), new PutObjectCommand({
    Bucket: config.publicBucket, Key: key, ContentType: contentType,
  }), { expiresIn: config.signedUrlTtlSeconds });
  return {
    key,
    url,
    publicUrl: `https://${config.publicAssetsDomain}/${key}`,
    expiresAt: new Date(Date.now() + config.signedUrlTtlSeconds * 1000).toISOString(),
  };
}
