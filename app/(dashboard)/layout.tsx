import Sidebar from '@/components/Sidebar'
import { ToastProvider } from '@/components/ToastProvider'
import LegalLinks from '@/components/LegalLinks'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <div className="app-shell">
        <Sidebar />
        <main className="main-content">
          {children}
          <footer style={{ flexShrink: 0, borderTop: '1px solid var(--border)', padding: '8px 28px' }}>
            <LegalLinks />
          </footer>
        </main>
      </div>
    </ToastProvider>
  )
}
