import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Privacy Policy — Bulk Email SaaS',
  description: 'Privacy policy for Bulk Email SaaS Gmail OAuth integration',
}

export default function PrivacyPage() {
  const lastUpdated = 'September 4, 2026'
  const appName = 'Bulk Email SaaS'
  const contactEmail = 'admin@bulk-email-saas.onrender.com'
  const appUrl = 'https://bulk-email-saas.onrender.com'

  return (
    <main style={{ maxWidth: 800, margin: '0 auto', padding: '48px 24px', fontFamily: 'system-ui, sans-serif', lineHeight: 1.7, color: '#e2e8f0' }}>
      <h1 style={{ fontSize: 32, fontWeight: 700, marginBottom: 8 }}>Privacy Policy</h1>
      <p style={{ color: '#94a3b8', marginBottom: 40 }}>Last updated: {lastUpdated}</p>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>1. Overview</h2>
        <p>
          {appName} (&quot;we&quot;, &quot;our&quot;, &quot;us&quot;) operates {appUrl}. This Privacy Policy explains how we
          collect, use, and protect your information when you use our bulk email scheduling service.
        </p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>2. Google OAuth &amp; Gmail Data</h2>
        <p>
          {appName} uses Google OAuth 2.0 to connect Gmail accounts for the purpose of sending
          scheduled emails on your behalf. When you connect a Gmail account:
        </p>
        <ul style={{ paddingLeft: 24, marginTop: 12 }}>
          <li style={{ marginBottom: 8 }}>We request only the <strong>gmail.send</strong> scope — the minimum permission needed to send emails.</li>
          <li style={{ marginBottom: 8 }}>We store your OAuth refresh token securely in our database to enable background email sending without requiring you to log in repeatedly.</li>
          <li style={{ marginBottom: 8 }}>We <strong>never</strong> read, access, or store the contents of your Gmail inbox.</li>
          <li style={{ marginBottom: 8 }}>We <strong>never</strong> share your Gmail credentials or tokens with any third party.</li>
          <li style={{ marginBottom: 8 }}>You can disconnect your Gmail account at any time from the Inboxes page, which permanently deletes your stored tokens.</li>
        </ul>
        <p style={{ marginTop: 16 }}>
          Our use and transfer of information received from Google APIs adheres to the{' '}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer" style={{ color: '#60a5fa' }}>
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>3. Information We Collect</h2>
        <ul style={{ paddingLeft: 24 }}>
          <li style={{ marginBottom: 8 }}><strong>Gmail address</strong> — to identify which account sends emails</li>
          <li style={{ marginBottom: 8 }}><strong>OAuth tokens</strong> — access token and refresh token, stored securely in our database</li>
          <li style={{ marginBottom: 8 }}><strong>Email send logs</strong> — timestamps, recipient addresses, and send status for campaigns you create</li>
        </ul>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>4. How We Use Your Information</h2>
        <ul style={{ paddingLeft: 24 }}>
          <li style={{ marginBottom: 8 }}>To send scheduled emails from your connected Gmail accounts</li>
          <li style={{ marginBottom: 8 }}>To automatically refresh OAuth tokens so scheduled campaigns run in the background</li>
          <li style={{ marginBottom: 8 }}>To display campaign send status and logs in your dashboard</li>
        </ul>
        <p style={{ marginTop: 12 }}>We do <strong>not</strong> use your data for advertising, analytics, or share it with any third parties.</p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>5. Data Retention &amp; Deletion</h2>
        <p>
          OAuth tokens are retained as long as your Gmail inbox is connected. You may disconnect
          any Gmail account at any time from the Inboxes page — this immediately and permanently
          deletes your stored OAuth tokens from our database.
        </p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>6. Security</h2>
        <p>
          We store OAuth tokens in a secure PostgreSQL database. Tokens are never exposed to the
          browser or frontend code. All communication between our servers and Google APIs uses HTTPS.
        </p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <h2 style={{ fontSize: 20, fontWeight: 600, marginBottom: 12 }}>7. Contact Us</h2>
        <p>
          If you have questions about this Privacy Policy, please contact us at:{' '}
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
