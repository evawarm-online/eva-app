import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Terms of Service — Bulk Email SaaS',
  description: 'Terms of service for Bulk Email SaaS',
}

export default function TermsPage() {
  const lastUpdated = 'September 4, 2026'
  const appName = 'Bulk Email SaaS'
  const contactEmail = 'admin@bulk-email-saas.onrender.com'
  const appUrl = 'https://bulk-email-saas.onrender.com'

  return (
    <main style={{ maxWidth: 800, margin: '0 auto', padding: '48px 24px', fontFamily: 'system-ui, sans-serif', lineHeight: 1.7, color: '#e2e8f0' }}>
      <h1 style={{ fontSize: 32, fontWeight: 700, marginBottom: 8 }}>Terms of Service</h1>
      <p style={{ color: '#94a3b8', marginBottom: 40 }}>Last updated: {lastUpdated}</p>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>1. Acceptance of Terms</h2>
        <p>
          By accessing or using {appName} at {appUrl}, you agree to be bound by these Terms of Service.
          If you do not agree, please do not use the service.
        </p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>2. Description of Service</h2>
        <p>
          {appName} is a bulk email scheduling platform that allows users to connect Gmail accounts
          via Google OAuth and schedule email campaigns to be sent automatically.
        </p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>3. Gmail Integration</h2>
        <p>
          By connecting a Gmail account, you authorize {appName} to send emails on your behalf
          using the Gmail API. You are responsible for:
        </p>
        <ul style={{ paddingLeft: 24, marginTop: 12 }}>
          <li style={{ marginBottom: 8 }}>Ensuring you have the right to send emails from the connected Gmail address</li>
          <li style={{ marginBottom: 8 }}>Complying with Gmail&apos;s usage policies and sending limits</li>
          <li style={{ marginBottom: 8 }}>Ensuring recipients have consented to receive your emails</li>
          <li style={{ marginBottom: 8 }}>Complying with anti-spam laws (CAN-SPAM, GDPR, etc.)</li>
        </ul>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>4. Acceptable Use</h2>
        <p>You agree <strong>not</strong> to use {appName} to:</p>
        <ul style={{ paddingLeft: 24, marginTop: 12 }}>
          <li style={{ marginBottom: 8 }}>Send spam or unsolicited emails</li>
          <li style={{ marginBottom: 8 }}>Send emails to recipients who have not opted in</li>
          <li style={{ marginBottom: 8 }}>Violate any applicable laws or regulations</li>
          <li style={{ marginBottom: 8 }}>Impersonate other individuals or organizations</li>
        </ul>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>5. Limitation of Liability</h2>
        <p>
          {appName} is provided &quot;as is&quot; without warranties of any kind. We are not liable for
          any damages resulting from your use of the service, including but not limited to email
          delivery failures, Gmail account suspensions, or data loss.
        </p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>6. Termination</h2>
        <p>
          You may stop using the service at any time. You may disconnect all Gmail accounts
          from the Inboxes page, which will delete all stored OAuth tokens.
        </p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>7. Changes to Terms</h2>
        <p>
          We reserve the right to modify these Terms at any time. Continued use of the service
          after changes constitutes acceptance of the new Terms.
        </p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>8. Contact</h2>
        <p>
          Questions about these Terms? Contact us at:{' '}
          <a href={`mailto:${contactEmail}`} style={{ color: '#60a5fa' }}>{contactEmail}</a>
        </p>
      </section>

      <hr style={{ borderColor: '#334155', marginBottom: 32 }} />
      <p style={{ color: '#64748b', fontSize: 14 }}>
        <a href="/" style={{ color: '#60a5fa' }}>← Back to {appName}</a>
      </p>
    </main>
  )
}
