import * as XLSX from 'xlsx'

export interface SheetGuideItem {
  sheet: string
  purpose: string
  columns: string[]
  notes: string[]
}

export const QUICK_LAUNCH_SHEET_GUIDE: SheetGuideItem[] = [
  {
    sheet: 'Campaign',
    purpose: 'Campaign & targeting metadata (1 data row)',
    columns: ['plan_name', 'client_name', 'group_name', 'timezone'],
    notes: [
      'client_name must match an existing Client in Evawarm.',
      'group_name is auto-created under that client if missing.',
      'timezone defaults to Asia/Kolkata if left blank.',
    ],
  },
  {
    sheet: 'Inboxes',
    purpose: 'Per-inbox mapping to recipient sets and content',
    columns: ['email', 'recipient_set_id', 'content_id'],
    notes: [
      'Map each inbox to its recipient_set_id (comma-separated for multiple) and content_id from the other sheets.',
      'Falls back automatically if only 1 recipient set or 1 content row exists.',
    ],
  },
  {
    sheet: 'Recipients',
    purpose: 'Side-by-side 2-column-per-set layout (or legacy 4-col)',
    columns: ['REC-1 | List Name', 'name | email', 'REC-2 | List Name', 'name | email'],
    notes: [
      '2 columns per set (name + email): put Set ID & List Name in Row 1, name & email headers in Row 2, and paste 30–40+ rows below.',
      'Legacy 4-column format (recipient_set_id | list_name | email | name) with fill-down is also supported.',
    ],
  },
  {
    sheet: 'Content',
    purpose: 'One or more reusable email templates',
    columns: ['content_id', 'name', 'subject', 'body', 'reply_to'],
    notes: [
      'Give each template a unique content_id (e.g. CNT-1, CNT-2).',
      'Supports {{name}} and {{email}} variables in subject and body.',
    ],
  },
  {
    sheet: 'Schedule',
    purpose: 'Chronological send slots',
    columns: ['date', 'start_time', 'emails_per_inbox', 'interval_minutes'],
    notes: [
      'date format: YYYY-MM-DD (or Excel date); start_time: HH:MM (24h).',
      'Each inbox sends up to emails_per_inbox per slot from its mapped recipient sets.',
    ],
  },
]

function futureDateString(daysAhead: number): string {
  const d = new Date()
  d.setDate(d.getDate() + daysAhead)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Builds the 5-sheet Quick Launch .xlsx workbook using the 2-column-per-set
 * Recipients layout, multi-content sheet, and per-inbox mapping columns.
 */
export function buildQuickLaunchTemplateWorkbook(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new()

  const campaignAoA = [
    ['plan_name', 'client_name', 'group_name', 'timezone'],
    ['Q4 Staff Announcement', 'Acme Corp', 'Staff Wave 1', 'Asia/Kolkata'],
  ]
  const wsCampaign = XLSX.utils.aoa_to_sheet(campaignAoA)
  wsCampaign['!cols'] = [{ wch: 26 }, { wch: 20 }, { wch: 20 }, { wch: 18 }]
  XLSX.utils.book_append_sheet(wb, wsCampaign, 'Campaign')

  const inboxesAoA = [
    ['email', 'recipient_set_id', 'content_id'],
    ['sender1@example.com', 'REC-1', 'CNT-1'],
    ['sender2@example.com', 'REC-1, REC-2', 'CNT-2'],
  ]
  const wsInboxes = XLSX.utils.aoa_to_sheet(inboxesAoA)
  wsInboxes['!cols'] = [{ wch: 28 }, { wch: 22 }, { wch: 14 }]
  XLSX.utils.book_append_sheet(wb, wsInboxes, 'Inboxes')

  const recipientsAoA = [
    ['REC-1', 'Staff Batch A', 'REC-2', 'Staff Batch B'],
    ['name', 'email', 'name', 'email'],
    ['Alice Johnson', 'alice@company.com', 'Charlie Patel', 'charlie@company.com'],
    ['Bob Verma', 'bob@company.com', 'Diana Rao', 'diana@company.com'],
  ]
  const wsRecipients = XLSX.utils.aoa_to_sheet(recipientsAoA)
  wsRecipients['!cols'] = [{ wch: 20 }, { wch: 28 }, { wch: 20 }, { wch: 28 }]
  XLSX.utils.book_append_sheet(wb, wsRecipients, 'Recipients')

  const contentAoA = [
    ['content_id', 'name', 'subject', 'body', 'reply_to'],
    [
      'CNT-1',
      'Staff Notice A',
      'Quarterly Internal Update for {{name}}',
      '<p>Hi {{name}},</p><p>Please review this week&apos;s internal team update.</p>',
      'hr@company.com',
    ],
    [
      'CNT-2',
      'Staff Notice B',
      'Operations Reminder — {{name}}',
      '<p>Hi {{name}},</p><p>Quick reminder about Friday&apos;s all-hands meeting.</p>',
      'hr@company.com',
    ],
  ]
  const wsContent = XLSX.utils.aoa_to_sheet(contentAoA)
  wsContent['!cols'] = [{ wch: 14 }, { wch: 22 }, { wch: 34 }, { wch: 52 }, { wch: 24 }]
  XLSX.utils.book_append_sheet(wb, wsContent, 'Content')

  const scheduleAoA = [
    ['date', 'start_time', 'emails_per_inbox', 'interval_minutes'],
    [futureDateString(1), '09:30', 5, 5],
    [futureDateString(2), '09:30', 5, 5],
  ]
  const wsSchedule = XLSX.utils.aoa_to_sheet(scheduleAoA)
  wsSchedule['!cols'] = [{ wch: 14 }, { wch: 14 }, { wch: 18 }, { wch: 18 }]
  XLSX.utils.book_append_sheet(wb, wsSchedule, 'Schedule')

  return wb
}

export function buildQuickLaunchTemplateBuffer(): Uint8Array {
  const wb = buildQuickLaunchTemplateWorkbook()
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as Uint8Array
}
