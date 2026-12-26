/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export', // static HTML to ./out for Cloudflare
  images: { unoptimized: true },
}

export default nextConfig
