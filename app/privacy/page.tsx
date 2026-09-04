import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Privacy Policy — Bulk Email SaaS',
  description: 'Privacy policy for Bulk Email SaaS Gmail OAuth integration',
}

export default function PrivacyPage() {
  return (
    <main style={{ maxWidth: 860, margin: '0 auto', padding: '48px 24px', fontFamily: 'Georgia, serif', lineHeight: 1.8, color: '#1a1a1a', background: '#fff', minHeight: '100vh' }}>
      <h1 style={{ fontSize: 36, fontWeight: 700, marginBottom: 8, fontFamily: 'system-ui, sans-serif' }}>Privacy Policy</h1>
      <p style={{ color: '#666', marginBottom: 48, fontSize: 15 }}>Last updated: September 4, 2026 · Effective: September 4, 2026</p>

      <p style={{ marginBottom: 32 }}>
        This Privacy Policy describes how Bulk Email SaaS (&quot;we&quot;, &quot;our&quot;, or &quot;us&quot;), operated at
        <strong> https://bulk-email-saas.onrender.com</strong>, collects, uses, stores, and protects information
        when you use our email scheduling platform. By using our service, you agree to the practices described in this policy.
      </p>

      {/* Section 1 */}
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, marginTop: 40, fontFamily: 'system-ui, sans-serif', borderBottom: '2px solid #eee', paddingBottom: 8 }}>1. Information We Collect</h2>
      <h3 style={{ fontSize: 17, fontWeight: 600, marginBottom: 8, marginTop: 20 }}>1.1 Account Information</h3>
      <p>When you use our platform, we collect:</p>
      <ul style={{ paddingLeft: 28, marginTop: 8, marginBottom: 16 }}>
        <li style={{ marginBottom: 6 }}>Your Gmail email address (used to identify your connected sender accounts)</li>
        <li style={{ marginBottom: 6 }}>Google account identifier (sub/ID) returned during OAuth authorization</li>
      </ul>

      <h3 style={{ fontSize: 17, fontWeight: 600, marginBottom: 8, marginTop: 20 }}>1.2 Google OAuth Tokens</h3>
      <p>When you connect a Gmail account via Google OAuth 2.0, Google provides us with:</p>
      <ul style={{ paddingLeft: 28, marginTop: 8, marginBottom: 16 }}>
        <li style={{ marginBottom: 6 }}><strong>Access token</strong> — short-lived token used to make authenticated Gmail API calls</li>
        <li style={{ marginBottom: 6 }}><strong>Refresh token</strong> — long-lived token used to obtain new access tokens when they expire, enabling background email sending without requiring repeated login</li>
        <li style={{ marginBottom: 6 }}><strong>Token expiry information</strong> — timestamp indicating when the access token expires</li>
        <li style={{ marginBottom: 6 }}><strong>Granted scopes</strong> — the specific Gmail permissions you authorized</li>
      </ul>
      <p>These tokens are stored securely in our database and are <strong>never exposed to your browser, frontend code, or any third party</strong>.</p>

      <h3 style={{ fontSize: 17, fontWeight: 600, marginBottom: 8, marginTop: 20 }}>1.3 Email Campaign Data</h3>
      <p>To operate the scheduling service, we store:</p>
      <ul style={{ paddingLeft: 28, marginTop: 8, marginBottom: 16 }}>
        <li style={{ marginBottom: 6 }}>Recipient email addresses you enter into the platform</li>
        <li style={{ marginBottom: 6 }}>Email subject lines and message body content you compose</li>
        <li style={{ marginBottom: 6 }}>Scheduled send times and campaign configuration</li>
        <li style={{ marginBottom: 6 }}>Send status logs (sent, failed, timestamp) for each email</li>
        <li style={{ marginBottom: 6 }}>Open tracking data (timestamp when a recipient opens an email) via a 1×1 tracking pixel</li>
      </ul>

      <h3 style={{ fontSize: 17, fontWeight: 600, marginBottom: 8, marginTop: 20 }}>1.4 Information We Do NOT Collect</h3>
      <ul style={{ paddingLeft: 28, marginTop: 8, marginBottom: 16 }}>
        <li style={{ marginBottom: 6 }}>We do <strong>not</strong> read, access, index, or store the contents of your Gmail inbox</li>
        <li style={{ marginBottom: 6 }}>We do <strong>not</strong> access your Gmail contacts, drafts, labels, or any data beyond what is needed to send emails</li>
        <li style={{ marginBottom: 6 }}>We do <strong>not</strong> collect payment information (no billing system is present)</li>
        <li style={{ marginBottom: 6 }}>We do <strong>not</strong> collect browser cookies beyond what Next.js requires for session management</li>
      </ul>

      {/* Section 2 */}
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, marginTop: 40, fontFamily: 'system-ui, sans-serif', borderBottom: '2px solid #eee', paddingBottom: 8 }}>2. How We Use Your Information</h2>
      <p>We use the information we collect exclusively to provide the email scheduling service:</p>
      <ul style={{ paddingLeft: 28, marginTop: 8, marginBottom: 16 }}>
        <li style={{ marginBottom: 6 }}><strong>Sending emails</strong> — using your connected Gmail account and the Gmail API to send emails you have scheduled</li>
        <li style={{ marginBottom: 6 }}><strong>Token management</strong> — automatically refreshing your OAuth access token using the stored refresh token so that scheduled campaigns execute in the background without requiring re-authentication</li>
        <li style={{ marginBottom: 6 }}><strong>Campaign tracking</strong> — recording send timestamps, delivery status, and open events to display in your dashboard</li>
        <li style={{ marginBottom: 6 }}><strong>Error reporting</strong> — logging authentication errors (without logging token values) to notify you when a Gmail account needs to be reconnected</li>
      </ul>
      <p><strong>We do not use your data for advertising, profiling, analytics resale, or any purpose beyond the direct operation of this service.</strong></p>

      {/* Section 3 */}
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, marginTop: 40, fontFamily: 'system-ui, sans-serif', borderBottom: '2px solid #eee', paddingBottom: 8 }}>3. Google API Services — Limited Use Disclosure</h2>
      <p>
        Bulk Email SaaS&apos;s use of information received from Google APIs adheres to the{' '}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer" style={{ color: '#1a73e8' }}>
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. Specifically:
      </p>
      <ul style={{ paddingLeft: 28, marginTop: 8, marginBottom: 16 }}>
        <li style={{ marginBottom: 6 }}>We only request the <code style={{ background: '#f5f5f5', padding: '2px 6px', borderRadius: 4 }}>gmail.send</code> scope — the minimum permission required to send emails on your behalf</li>
        <li style={{ marginBottom: 6 }}>We do not transfer your Google data to third parties except as necessary to provide the service (e.g., the Gmail API itself)</li>
        <li style={{ marginBottom: 6 }}>We do not use Google data to serve advertisements</li>
        <li style={{ marginBottom: 6 }}>We do not allow humans to read your Google data unless you explicitly request support assistance and grant permission</li>
        <li style={{ marginBottom: 6 }}>Google data is used only to send emails that you explicitly schedule through our platform</li>
      </ul>

      {/* Section 4 */}
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, marginTop: 40, fontFamily: 'system-ui, sans-serif', borderBottom: '2px solid #eee', paddingBottom: 8 }}>4. Data Storage and Security</h2>
      <ul style={{ paddingLeft: 28, marginTop: 8, marginBottom: 16 }}>
        <li style={{ marginBottom: 6 }}>All data is stored in a PostgreSQL database hosted on Neon (a cloud database provider) using SSL-encrypted connections</li>
        <li style={{ marginBottom: 6 }}>OAuth tokens are stored server-side only and are never transmitted to or stored in your browser</li>
        <li style={{ marginBottom: 6 }}>All communication between our application and Google APIs uses HTTPS (TLS encryption)</li>
        <li style={{ marginBottom: 6 }}>Our application is deployed on Render.com with HTTPS enforced on all endpoints</li>
        <li style={{ marginBottom: 6 }}>Authentication errors are logged without logging the token values themselves</li>
      </ul>

      {/* Section 5 */}
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, marginTop: 40, fontFamily: 'system-ui, sans-serif', borderBottom: '2px solid #eee', paddingBottom: 8 }}>5. Data Retention and Deletion</h2>
      <ul style={{ paddingLeft: 28, marginTop: 8, marginBottom: 16 }}>
        <li style={{ marginBottom: 6 }}><strong>OAuth tokens</strong> — retained as long as your Gmail account is connected. Deleted immediately and permanently when you disconnect an account via the Inboxes page.</li>
        <li style={{ marginBottom: 6 }}><strong>Campaign logs</strong> — retained indefinitely unless you delete them from the dashboard</li>
        <li style={{ marginBottom: 6 }}><strong>Recipient data</strong> — retained until you remove recipients from the platform</li>
      </ul>
      <p>
        You can revoke our access to your Gmail account at any time by visiting{' '}
        <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer" style={{ color: '#1a73e8' }}>
          https://myaccount.google.com/permissions
        </a>{' '}
        and removing Bulk Email SaaS from the list of authorized apps.
      </p>

      {/* Section 6 */}
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, marginTop: 40, fontFamily: 'system-ui, sans-serif', borderBottom: '2px solid #eee', paddingBottom: 8 }}>6. Third-Party Services</h2>
      <p>We use the following third-party services to operate the platform:</p>
      <ul style={{ paddingLeft: 28, marginTop: 8, marginBottom: 16 }}>
        <li style={{ marginBottom: 6 }}><strong>Google Gmail API</strong> — for sending emails via authorized Gmail accounts (<a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer" style={{ color: '#1a73e8' }}>Google Privacy Policy</a>)</li>
        <li style={{ marginBottom: 6 }}><strong>Neon</strong> — PostgreSQL cloud database for storing application data (<a href="https://neon.tech/privacy-policy" target="_blank" rel="noreferrer" style={{ color: '#1a73e8' }}>Neon Privacy Policy</a>)</li>
        <li style={{ marginBottom: 6 }}><strong>Render.com</strong> — cloud hosting provider (<a href="https://render.com/privacy" target="_blank" rel="noreferrer" style={{ color: '#1a73e8' }}>Render Privacy Policy</a>)</li>
      </ul>
      <p>We do not sell, rent, or share your data with any other third parties.</p>

      {/* Section 7 */}
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, marginTop: 40, fontFamily: 'system-ui, sans-serif', borderBottom: '2px solid #eee', paddingBottom: 8 }}>7. Your Rights</h2>
      <p>You have the right to:</p>
      <ul style={{ paddingLeft: 28, marginTop: 8, marginBottom: 16 }}>
        <li style={{ marginBottom: 6 }}><strong>Access</strong> — request a copy of the data we hold about you</li>
        <li style={{ marginBottom: 6 }}><strong>Deletion</strong> — request deletion of your data, including all stored OAuth tokens</li>
        <li style={{ marginBottom: 6 }}><strong>Revocation</strong> — disconnect any Gmail account at any time, immediately revoking our access</li>
        <li style={{ marginBottom: 6 }}><strong>Correction</strong> — update or correct inaccurate data in your account</li>
      </ul>
      <p>To exercise these rights, contact us at the email address below.</p>

      {/* Section 8 */}
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, marginTop: 40, fontFamily: 'system-ui, sans-serif', borderBottom: '2px solid #eee', paddingBottom: 8 }}>8. Changes to This Policy</h2>
      <p>
        We may update this Privacy Policy from time to time. When we do, we will update the &quot;Last updated&quot; date at the top.
        Continued use of the service after changes constitutes acceptance of the updated policy.
      </p>

      {/* Section 9 */}
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, marginTop: 40, fontFamily: 'system-ui, sans-serif', borderBottom: '2px solid #eee', paddingBottom: 8 }}>9. Contact Us</h2>
      <p>
        If you have questions or requests regarding this Privacy Policy or your data, please contact:
      </p>
      <address style={{ fontStyle: 'normal', marginTop: 12, padding: '16px 20px', background: '#f9f9f9', borderRadius: 8, display: 'inline-block' }}>
        <strong>Bulk Email SaaS</strong><br />
        Email: <a href="mailto:admin@bulk-email-saas.onrender.com" style={{ color: '#1a73e8' }}>admin@bulk-email-saas.onrender.com</a><br />
        Website: <a href="https://bulk-email-saas.onrender.com" style={{ color: '#1a73e8' }}>https://bulk-email-saas.onrender.com</a>
      </address>

      <hr style={{ borderColor: '#eee', marginTop: 48, marginBottom: 24 }} />
      <p style={{ color: '#888', fontSize: 14 }}>
        <a href="/" style={{ color: '#1a73e8' }}>← Back to Bulk Email SaaS</a>
        {' · '}
        <a href="/terms" style={{ color: '#1a73e8' }}>Terms of Service</a>
      </p>
    </main>
  )
}
