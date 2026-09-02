import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Bulk Email SaaS — Internal Dashboard',
  description: 'Manage sender inboxes, recipients, content, and scheduled email sends.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>
        {children}
      </body>
    </html>
  )
}
