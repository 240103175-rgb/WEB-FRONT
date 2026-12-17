/** @type {import('next').NextConfig} */
const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
// Presigned uploads go straight to the bucket (e.g. https://bucket.s3.eu-central-1.amazonaws.com).
const UPLOAD = process.env.NEXT_PUBLIC_UPLOAD_ORIGIN ?? '';

const csp = [
  "default-src 'self'",
  // React Fast Refresh needs eval in `next dev` only; production CSP never allows it.
  `script-src 'self' 'unsafe-inline' https://telegram.org${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`,
  'frame-src https://oauth.telegram.org',
  `img-src 'self' data: https: ${API}`,
  "style-src 'self' 'unsafe-inline'",
  `connect-src 'self' ${API} ${UPLOAD}`.trim(),
  "frame-ancestors 'none'",
].join('; ');

export default {
  // Minimal runtime image (Dockerfile copies .next/standalone). NEXT_STANDALONE=0 on Windows hosts without symlink rights.
  output: process.env.NEXT_STANDALONE === '0' ? undefined : 'standalone',
  distDir: process.env.NEXT_DIST_DIR ?? '.next', // E2E uses its own build dir so it never shares a dev cache
  poweredByHeader: false,
  // No dev-mode overlay bubble: it covered prices in the design screenshots (design-review Pass 4).
  devIndicators: false,
  transpilePackages: ['@silteme/api-client'],
  async rewrites() {
    // Public pages live at silteme.kz/@handle (Next treats "@folder" as a parallel-route slot, so rewrite).
    return [{ source: '/@:handle', destination: '/p/:handle' }];
  },
  async headers() {
    // Defence in depth: the NGINX ingress sets the same headers at the edge.
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
        ],
      },
    ];
  },
};
