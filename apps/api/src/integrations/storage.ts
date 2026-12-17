// Object storage for product images (public) and digital PDFs (private).
// AWS SigV4 presigning is pure local crypto (no SDK, no network in the request path), like stripe.ts.
// MockStorage keeps the same contract on local disk so dev, CI and E2E need no cloud account.
import { createHash, createHmac } from 'node:crypto';
import { safeEqual } from '../lib/crypto.js';

export const UPLOAD_RULES = {
  image: { types: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 5 * 1024 * 1024, prefix: 'pub' },
  file: { types: ['application/pdf'], maxBytes: 20 * 1024 * 1024, prefix: 'priv' },
} as const;
export type UploadKind = keyof typeof UPLOAD_RULES;

export interface PresignedPost {
  url: string;
  fields: Record<string, string>;
}
export interface PresignInput {
  key: string;
  contentType: string;
  maxBytes: number;
  expiresAt: Date;
}

export interface StorageGateway {
  readonly kind: 'mock' | 's3';
  presignPost(input: PresignInput): PresignedPost;
  /** Public URL for keys under `pub/`. */
  publicUrl(key: string): string;
  /** Short-lived URL for a private key (digital downloads, invariant I5). */
  signedGetUrl(key: string, ttlSec: number, now?: Date): string;
}

const sha256hex = (s: string) => createHash('sha256').update(s).digest('hex');
const hmac = (k: Buffer | string, s: string) => createHmac('sha256', k).update(s).digest();
const amzDate = (d: Date) =>
  d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, ''); // 20261217T101500Z
const encodeKey = (key: string) => key.split('/').map(encodeURIComponent).join('/');
const rfc3986 = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

interface S3Config {
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Path-style endpoint for S3-compatible stores (R2, MinIO). Default: virtual-hosted AWS. */
  endpoint?: string;
  publicBaseUrl?: string;
}

export class S3Storage implements StorageGateway {
  readonly kind = 's3' as const;
  constructor(private readonly c: S3Config) {}

  private base(): string {
    return this.c.endpoint
      ? `${this.c.endpoint.replace(/\/$/, '')}/${this.c.bucket}`
      : `https://${this.c.bucket}.${this.c.region === 'us-east-1' ? 's3' : `s3.${this.c.region}`}.amazonaws.com`;
  }
  private signingKey(day: string): Buffer {
    const kDate = hmac(`AWS4${this.c.secretAccessKey}`, day);
    return hmac(hmac(hmac(kDate, this.c.region), 's3'), 'aws4_request');
  }

  presignPost({ key, contentType, maxBytes, expiresAt }: PresignInput, now = new Date()): PresignedPost {
    const date = amzDate(now);
    const credential = `${this.c.accessKeyId}/${date.slice(0, 8)}/${this.c.region}/s3/aws4_request`;
    const policy = Buffer.from(
      JSON.stringify({
        expiration: expiresAt.toISOString(),
        conditions: [
          { bucket: this.c.bucket },
          { key },
          { 'Content-Type': contentType },
          ['content-length-range', 1, maxBytes],
          { 'x-amz-algorithm': 'AWS4-HMAC-SHA256' },
          { 'x-amz-credential': credential },
          { 'x-amz-date': date },
        ],
      }),
    ).toString('base64');
    const signature = hmac(this.signingKey(date.slice(0, 8)), policy).toString('hex');
    return {
      url: `${this.base()}/`,
      fields: {
        key,
        'Content-Type': contentType,
        Policy: policy,
        'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
        'X-Amz-Credential': credential,
        'X-Amz-Date': date,
        'X-Amz-Signature': signature,
      },
    };
  }

  publicUrl(key: string): string {
    return `${(this.c.publicBaseUrl ?? this.base()).replace(/\/$/, '')}/${encodeKey(key)}`;
  }

  signedGetUrl(key: string, ttlSec: number, now = new Date()): string {
    const url = new URL(`${this.base()}/${encodeKey(key)}`);
    const date = amzDate(now);
    const scope = `${date.slice(0, 8)}/${this.c.region}/s3/aws4_request`;
    const params: [string, string][] = [
      ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
      ['X-Amz-Credential', `${this.c.accessKeyId}/${scope}`],
      ['X-Amz-Date', date],
      ['X-Amz-Expires', String(ttlSec)],
      ['X-Amz-SignedHeaders', 'host'],
    ];
    const query = params.map(([k, v]) => `${rfc3986(k)}=${rfc3986(v)}`).join('&');
    const canonical = ['GET', url.pathname, query, `host:${url.host}`, '', 'host', 'UNSIGNED-PAYLOAD'].join(
      '\n',
    );
    const toSign = ['AWS4-HMAC-SHA256', date, scope, sha256hex(canonical)].join('\n');
    const sig = hmac(this.signingKey(date.slice(0, 8)), toSign).toString('hex');
    return `${url.origin}${url.pathname}?${query}&X-Amz-Signature=${sig}`;
  }
}

/** Local-disk stand-in. Policies are HMAC-signed and enforced by the /v1/dev-uploads route. */
export class MockStorage implements StorageGateway {
  readonly kind = 'mock' as const;
  constructor(
    private readonly apiUrl: string,
    private readonly secret: string,
  ) {}

  policySig(key: string, contentType: string, maxBytes: number, exp: number): string {
    return createHmac('sha256', this.secret)
      .update(`upload|${key}|${contentType}|${maxBytes}|${exp}`)
      .digest('base64url');
  }
  getSig(key: string, exp: number): string {
    return createHmac('sha256', this.secret).update(`get|${key}|${exp}`).digest('base64url');
  }
  verifyGet(key: string, exp: number, sig: string, nowSec = Math.floor(Date.now() / 1000)): boolean {
    return exp >= nowSec && safeEqual(sig, this.getSig(key, exp));
  }

  presignPost({ key, contentType, maxBytes, expiresAt }: PresignInput): PresignedPost {
    const exp = Math.floor(expiresAt.getTime() / 1000);
    return {
      url: `${this.apiUrl}/v1/dev-uploads`,
      fields: {
        key,
        'Content-Type': contentType,
        'x-max-bytes': String(maxBytes),
        'x-exp': String(exp),
        'x-sig': this.policySig(key, contentType, maxBytes, exp),
      },
    };
  }
  publicUrl(key: string): string {
    return `${this.apiUrl}/v1/files/${encodeKey(key)}`;
  }
  signedGetUrl(key: string, ttlSec: number, now = new Date()): string {
    const exp = Math.floor(now.getTime() / 1000) + ttlSec;
    return `${this.publicUrl(key)}?exp=${exp}&sig=${this.getSig(key, exp)}`;
  }
}

/** Magic-byte sniffing: the declared Content-Type must match the bytes (defence in depth for the mock). */
export function sniffType(buf: Buffer): string | null {
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'image/png';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP')
    return 'image/webp';
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}
