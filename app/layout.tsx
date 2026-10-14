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
    <html lang="en">
      <head>
        {/* ── Theme flash prevention — runs before paint ── */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('theme');if(t==='light')document.documentElement.classList.add('light');}catch(e){}})()`,
          }}
        />
      </head>
      <body>
        {children}
      </body>
    </html>
  )
}
