import './globals.css'
import type { Metadata, Viewport } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import { PORTFOLIO } from '@/lib/articles'

const description =
  'Type a few letters and watch a tiny language model guess the next one. Step through every number, change the weights, or bring your own model.'

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fcfcfb' },
    { media: '(prefers-color-scheme: dark)', color: '#0e0e0d' },
  ],
}

export const metadata: Metadata = {
  metadataBase: new URL('https://lab.ebotwe.dev'),
  title: { default: 'Sankofa Lab: inside a tiny language model', template: '%s | Sankofa Lab' },
  description,
  openGraph: { title: 'Sankofa Lab', description, url: '/', siteName: 'Sankofa Lab', type: 'website' },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`bg-paper text-ink ${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="antialiased mx-auto max-w-[800px] px-6 pt-16 pb-12 sm:pt-24">
        <a href="#main" className="skip-link">Skip to content</a>
        <main id="main" className="min-w-0">{children}</main>
        <footer className="mt-16 text-center text-sm text-muted">
          Sankofa Lab, by <a className="underline" href={PORTFOLIO}>Emmanuel Botwe</a>
        </footer>
      </body>
    </html>
  )
}
