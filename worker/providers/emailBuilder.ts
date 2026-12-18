/**
 * Builds an HTML email body that includes:
 * 1. The message content — if it's already HTML (from rich text editor) use it directly,
 *    otherwise convert plain text newlines to <br> tags
 * 2. A 1x1 invisible tracking pixel that pings back when the email is opened
 *
 * The BASE_URL must be publicly accessible for tracking to work.
 * For local dev: use ngrok or similar to expose localhost.
 */
function isHtml(str: string): boolean {
  return /<[a-z][\s\S]*>/i.test(str)
}

function formatFragment(content: string): string {
  if (isHtml(content)) return content
  return content
    .split(/\n\n+/)
    .map(para => {
      const lines = para
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>')
      return `<p style="margin:0 0 14px 0;text-align:left;">${lines}</p>`
    })
    .join('')
}

export function buildHtmlBody(message: string, scheduledEmailId: string, signature?: string): string {
  const baseUrl = process.env.APP_BASE_URL || 'http://localhost:3000'
  const trackingUrl = `${baseUrl}/api/track/open/${scheduledEmailId}`

  const htmlBody = formatFragment(message)
  const cleanSig = signature?.trim()
  const signatureHtml = cleanSig
    ? `<div style="margin-top:24px;padding-top:14px;border-top:1px solid #e5e7eb;font-size:13.5px;color:#4b5563;">${formatFragment(cleanSig)}</div>`
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:0;background:#ffffff;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"
         style="background:#ffffff;">
    <tr>
      <td style="padding:32px 40px 32px 40px;">
        <div style="
          font-family: Arial, Helvetica, sans-serif;
          font-size: 15px;
          line-height: 1.7;
          color: #1a1a1a;
          text-align: left;
          max-width: 600px;
        ">
          ${htmlBody}
          ${signatureHtml}
        </div>
        <!-- Tracking pixel -->
        <img src="${trackingUrl}" width="1" height="1" border="0" alt=""
             style="display:block;width:1px;height:1px;border:0;margin:0;padding:0;" />
      </td>
    </tr>
  </table>
</body>
</html>`
}


/**
 * Builds the base64url-encoded raw RFC 2822 message for Gmail API.
 * Uses HTML content-type so the tracking pixel works.
 */
export function buildRawGmailMessage(params: {
  from: string
  to: string
  replyTo: string
  subject: string
  htmlBody: string
  plainText?: string
}): string {
  const boundary = `boundary_${Date.now()}`

  // Base64-encode the HTML body so the declared encoding matches the content
  const htmlBodyB64 = Buffer.from(params.htmlBody, 'utf-8').toString('base64')

  // Plain-text fallback (strip HTML tags or use provided plainText)
  const plainText = params.plainText ?? params.htmlBody.replace(/<[^>]+>/g, '')
  const plainTextB64 = Buffer.from(plainText, 'utf-8').toString('base64')

  const raw = [
    `From: ${params.from}`,
    `To: ${params.to}`,
    `Reply-To: ${params.replyTo}`,
    `Subject: ${params.subject}`,
    `MIME-Version: 1.0`,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ``,
    // Plain-text part (must come first in multipart/alternative)
    `--${boundary}`,
    `Content-Type: text/plain; charset=UTF-8`,
    `Content-Transfer-Encoding: base64`,
    ``,
    plainTextB64,
    ``,
    // HTML part
    `--${boundary}`,
    `Content-Type: text/html; charset=UTF-8`,
    `Content-Transfer-Encoding: base64`,
    ``,
    htmlBodyB64,
    ``,
    `--${boundary}--`,
  ].join('\r\n')

  return Buffer.from(raw)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}
