import type { EmailProvider, SendEmailParams, SendResult } from './EmailProvider'

export class DemoEmailProvider implements EmailProvider {
  async send(params: SendEmailParams): Promise<SendResult> {
    // Simulate a small delay as if sending
    await new Promise((resolve) => setTimeout(resolve, 300))

    // Randomly fail ~5% of the time to simulate real-world behavior
    if (Math.random() < 0.05) {
      return {
        success: false,
        errorMessage: 'Demo provider: simulated transient failure',
      }
    }

    const baseUrl = process.env.APP_BASE_URL || 'http://localhost:3000'
    const trackingUrl = `${baseUrl}/api/track/open/${params.scheduledEmailId}`
    const sigSection = params.signature?.trim()
      ? `\n--\n${params.signature.trim()}`
      : ''

    const generatedBody = `
========================================
  DEMO EMAIL — NOT ACTUALLY SENT
========================================
From:     ${params.from}
To:       ${params.to}
Reply-To: ${params.replyTo || 'N/A'}
Subject:  ${params.subject}
----------------------------------------
${params.body}${sigSection}
========================================
Processed:    ${new Date().toISOString()}
Provider:     Demo (no real email sent)
Tracking URL: ${trackingUrl}
========================================
    `.trim()

    return {
      success: true,
      generatedBody,
    }
  }

  async checkConnection(_inboxId: string): Promise<boolean> {
    // Demo provider is always connected
    return true
  }
}
