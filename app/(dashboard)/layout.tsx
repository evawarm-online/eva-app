import Sidebar from '@/components/Sidebar'
import { ToastProvider } from '@/components/ToastProvider'

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <div className="app-shell">
        <Sidebar />
        <main className="main-content">
          {children}
        </main>
      </div>
    </ToastProvider>
  )
}
