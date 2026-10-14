import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Sign In — Bulk Email SaaS',
  description: 'Sign in to access the Bulk Email SaaS dashboard',
}

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
