import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Sign In — Evawarm Web App',
  description: 'Sign in to access the Evawarm Web App dashboard',
}

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
