// Seller uploads: presigned POST (S3 enforces type + size in its policy), plus the local-disk mock target.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { MockStorage, sniffType, UPLOAD_RULES, type UploadKind } from '../integrations/storage.js';
import { parse, requireCreator } from '../lib/http.js';
import { uuidv7 } from '../lib/ids.js';
import { ProblemError, notFound } from '../lib/problem.js';

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
const TYPE_OF_EXT = Object.fromEntries(Object.entries(EXT).map(([t, e]) => [e, t]));
// Exactly the shape we mint: no "..", no absolute paths, no foreign prefixes.
const KEY_RE = /^(pub|priv)\/u\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;
const UPLOAD_TTL_SEC = 600;

const UploadRequest = z.object({
  kind: z.enum(['image', 'file']),
  content_type: z.string(),
  size: z.number().int().min(1),
});

const badUpload = (detail: string) => new ProblemError(400, 'Bad Request', detail);

/** The private key prefix a seller may reference from their own products (IDOR guard). */
export const ownFilePrefix = (creatorId: string) => `priv/u/${creatorId}/`;

export async function uploadRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const storage = ctx.integrations.storage;

  app.post('/me/uploads', async (req, reply) => {
    const creatorId = await requireCreator(ctx, req);
    const b = parse(UploadRequest, req.body);
    const rule = UPLOAD_RULES[b.kind as UploadKind];
    if (!(rule.types as readonly string[]).includes(b.content_type))
      throw badUpload(`${b.kind} must be one of ${rule.types.join(', ')}`);
    if (b.size > rule.maxBytes)
      throw badUpload(`${b.kind} must be at most ${rule.maxBytes / 1024 / 1024} MB`);
    const key = `${rule.prefix}/u/${creatorId}/${uuidv7()}.${EXT[b.content_type]}`;
    const expiresAt = new Date(Date.now() + UPLOAD_TTL_SEC * 1000);
    const post = storage.presignPost({
      key,
      contentType: b.content_type,
      maxBytes: rule.maxBytes,
      expiresAt,
    });
    return reply.status(201).send({
      ...post,
      key,
      public_url: b.kind === 'image' ? storage.publicUrl(key) : null,
      expires_at: expiresAt.toISOString(),
    });
  });

  if (storage instanceof MockStorage) await mockStorageRoutes(app, ctx, storage);
}

async function mockStorageRoutes(app: FastifyInstance, ctx: AppContext, storage: MockStorage) {
  const root = resolve(ctx.cfg.UPLOAD_DIR);
  const pathOf = (key: string) => join(root, ...key.split('/'));

  await app.register(async (scope) => {
    scope.addContentTypeParser(
      'multipart/form-data',
      { parseAs: 'buffer', bodyLimit: 21 * 1024 * 1024 },
      (_r, body, done) => done(null, body),
    );

    // Mirrors what S3 checks for a presigned POST: signature, expiry, Content-Type, size.
    scope.post('/dev-uploads', async (req, reply) => {
      const form = await new Request('http://upload.local', {
        method: 'POST',
        headers: { 'content-type': String(req.headers['content-type']) },
        body: new Uint8Array(req.body as Buffer),
      }).formData();
      const field = (n: string) => String(form.get(n) ?? '');
      const [key, type, max, exp] = [
        field('key'),
        field('Content-Type'),
        Number(field('x-max-bytes')),
        Number(field('x-exp')),
      ];
      const file = form.get('file');
      if (!KEY_RE.test(key) || !(file instanceof Blob)) throw badUpload('Malformed upload');
      if (exp < Date.now() / 1000 || field('x-sig') !== storage.policySig(key, type, max, exp))
        throw new ProblemError(403, 'Forbidden', 'Upload policy invalid or expired');
      const buf = Buffer.from(await file.arrayBuffer());
      if (buf.length > max) throw badUpload('File too large');
      if (sniffType(buf) !== type || TYPE_OF_EXT[key.split('.').pop()!] !== type)
        throw badUpload('File content does not match its type');
      await mkdir(dirname(pathOf(key)), { recursive: true });
      await writeFile(pathOf(key), buf);
      return reply.status(204).send();
    });
  });

  app.get('/files/*', async (req, reply) => {
    const key = decodeURIComponent((req.params as { '*': string })['*']);
    if (!KEY_RE.test(key)) throw notFound('File');
    if (key.startsWith('priv/')) {
      const q = req.query as { exp?: string; sig?: string };
      if (!storage.verifyGet(key, Number(q.exp), q.sig ?? ''))
        throw new ProblemError(403, 'Forbidden', 'Link expired');
    }
    const buf = await readFile(pathOf(key)).catch(() => null);
    if (!buf) throw notFound('File');
    return reply
      .type(TYPE_OF_EXT[key.split('.').pop()!]!)
      .header(
        'Cache-Control',
        key.startsWith('pub/') ? 'public, max-age=31536000, immutable' : 'private, no-store',
      )
      .header('Cross-Origin-Resource-Policy', 'cross-origin')
      .send(buf);
  });
}
