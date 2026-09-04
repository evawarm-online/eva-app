import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Bulk Email SaaS — Internal Dashboard',
  description: 'Manage sender inboxes, recipients, content, and scheduled email sends.',
  verification: {
    google: 'bqUm8KZFBrkMw2QV5XaBINVMtGwsORk-dTTDYufv0bU',
  },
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
