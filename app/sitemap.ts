import type { MetadataRoute } from 'next'

export const dynamic = 'force-static'

export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/docs'].map((page) => ({ url: `https://visualmachines.app${page}` }))
}
