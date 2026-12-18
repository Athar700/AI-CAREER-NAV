/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.supabase.co' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' }, // Google avatars
    ],
  },
  experimental: {
    serverActions: { allowedOrigins: ['localhost:3000', process.env.NEXT_PUBLIC_APP_URL?.replace(/^https?:\/\//, '') ?? ''] },
    // pdf-parse v2 uses pdfjs-dist (ESM .mjs) and loads a worker file at runtime.
    // If webpack bundles them, require.resolve('pdfjs-dist/.../pdf.worker.mjs')
    // can't locate the real on-disk file and the "fake worker" fallback fires.
    // Keep them as real Node modules at runtime.
    serverComponentsExternalPackages: ['pdf-parse', 'pdfjs-dist', 'mammoth', '@napi-rs/canvas'],
  },
};

module.exports = nextConfig;
