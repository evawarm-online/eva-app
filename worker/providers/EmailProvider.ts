// Email Provider Abstract Interface
export interface SendEmailParams {
  from: string
  to: string
  replyTo?: string
  subject: string
  body: string
  signature?: string
  scheduledEmailId: string
}

export interface SendResult {
  success: boolean
  generatedBody?: string
  errorMessage?: string
}

export interface EmailProvider {
  send(params: SendEmailParams): Promise<SendResult>
  checkConnection(inboxId: string): Promise<boolean>
}
