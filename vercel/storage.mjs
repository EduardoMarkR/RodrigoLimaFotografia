import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const metadataKey = 'rl-meta';

function metadata(result) {
  const encoded = result.Metadata?.[metadataKey];
  return { etag: result.ETag, customMetadata: encoded ? JSON.parse(Buffer.from(encoded, 'base64url')) : {} };
}

export function createBucket(env) {
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = env;
  const settings = [R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY];
  if (!settings.some(Boolean)) {
    return { available: false, async head() { return null; }, async get() { return null; }, async list() { return { objects: [], truncated: false }; } };
  }
  if (!settings.every(Boolean)) throw new Error('Configuração do armazenamento incompleta.');
  const client = new S3Client({
    region: 'auto', endpoint: R2_ENDPOINT, forcePathStyle: true,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
  });

  async function getObject(command) {
    try { return await client.send(command); }
    catch (error) { if (error.$metadata?.httpStatusCode === 404) return null; throw error; }
  }

  async function head(key) {
    const result = await getObject(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: key }));
    return result ? metadata(result) : null;
  }

  return {
    available: true,
    head,
    async get(key, options) {
      const offset = options?.range?.offset;
      const result = await getObject(new GetObjectCommand({ Bucket: R2_BUCKET, Key: key, Range: offset ? `bytes=${offset}-` : undefined }));
      if (!result) return null;
      return {
        ...metadata(result),
        get body() { return result.Body.transformToWebStream(); },
        async arrayBuffer() { return Uint8Array.from(await result.Body.transformToByteArray()).buffer; },
      };
    },
    async list({ prefix, cursor }) {
      const page = await client.send(new ListObjectsV2Command({ Bucket: R2_BUCKET, Prefix: prefix, ContinuationToken: cursor, MaxKeys: 24 }));
      const objects = await Promise.all((page.Contents ?? []).map(item => head(item.Key)));
      return { objects: objects.filter(Boolean), truncated: Boolean(page.IsTruncated), cursor: page.NextContinuationToken };
    },
    async put(key, value, { customMetadata, onlyIf } = {}) {
      const body = typeof value === 'string' ? Buffer.from(value) : new Uint8Array(value);
      const Meta = customMetadata ? { [metadataKey]: Buffer.from(JSON.stringify(customMetadata)).toString('base64url') } : undefined;
      try {
        const result = await client.send(new PutObjectCommand({ Bucket: R2_BUCKET, Key: key, Body: body, Metadata: Meta,
          IfMatch: onlyIf?.etagMatches, IfNoneMatch: onlyIf?.etagDoesNotMatch,
        }));
        return { etag: result.ETag, customMetadata };
      } catch (error) {
        if ([409, 412].includes(error.$metadata?.httpStatusCode)) return null;
        throw error;
      }
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: R2_BUCKET, Key: key }));
    },
  };
}
