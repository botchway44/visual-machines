import './globals.css'
import type { Metadata, Viewport } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'

const PORTFOLIO = 'https://ebotwe.dev'

const description =
  'An interactive visualization of tiny language models. Type a few letters, watch the machine guess the next one, step through every number and change the weights.'

const card = { url: '/og.png', width: 1200, height: 630, alt: 'Visual Machines: the letters t, h, e and a space feed one point, and lines lead to its five best guesses for the next letter' }

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fcfcfb' },
    { media: '(prefers-color-scheme: dark)', color: '#0e0e0d' },
  ],
}

export const metadata: Metadata = {
  metadataBase: new URL('https://visualmachines.app'),
  title: { default: 'Visual Machines: see how a tiny language model guesses', template: '%s | Visual Machines' },
  description,
  openGraph: { title: 'Visual Machines', description, url: '/', siteName: 'Visual Machines', type: 'website', images: [card] },
  twitter: { card: 'summary_large_image', images: [card] },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`bg-paper text-ink ${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="antialiased mx-auto max-w-[800px] px-6 pt-16 pb-12 sm:pt-24">
        <a href="#main" className="skip-link">Skip to content</a>
        <main id="main" className="min-w-0">{children}</main>
        <footer className="mt-16 text-center text-sm text-muted">
          Visual Machines, by <a className="underline" href={PORTFOLIO}>Emmanuel Botwe</a>
        </footer>
      </body>
    </html>
  )
}
