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
    purpose: 'Per-inbox mapping to recipient sets',
    columns: ['email', 'recipient_set_id'],
    notes: [
      'Map each inbox to its recipient_set_id (comma-separated for multiple) from the Recipients sheet.',
      'Falls back automatically if only 1 recipient set exists.',
      'Each inbox sends the content assigned to it on the Inboxes page; assign content there before launching.',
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
 * Builds the 4-sheet Quick Launch .xlsx workbook using the 2-column-per-set
 * Recipients layout and per-inbox mapping columns. Content is not part of the
 * workbook: each inbox sends the content assigned to it on the Inboxes page.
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
    ['email', 'recipient_set_id'],
    ['sender1@example.com', 'REC-1'],
    ['sender2@example.com', 'REC-1, REC-2'],
  ]
  const wsInboxes = XLSX.utils.aoa_to_sheet(inboxesAoA)
  wsInboxes['!cols'] = [{ wch: 28 }, { wch: 22 }]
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
