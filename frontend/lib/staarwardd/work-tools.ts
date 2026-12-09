/** STAAR Work tools. Names are exactly the ones on the locked STAAR Work artwork. */
export type WorkToolId = 'schedule' | 'projects' | 'calendar' | 'finance' | 'documents' | 'workforce' | 'employer' | 'import' | 'setup';

export const WORK_TOOLS: ReadonlyArray<{ id: WorkToolId; name: string; detail: string; group: 'tools' | 'connect' }> = [
  { id: 'schedule', name: 'Schedule & Shifts', detail: 'Your shifts, hours and overlaps', group: 'tools' },
  { id: 'projects', name: 'Projects & Tasks', detail: 'Open work and priorities', group: 'tools' },
  { id: 'calendar', name: 'Calendar & Meetings', detail: 'Google or Microsoft calendar, read-only', group: 'tools' },
  { id: 'finance', name: 'Financial Command (CAD)', detail: 'Income, expenses and net in Canadian dollars', group: 'tools' },
  { id: 'documents', name: 'Documents & Files', detail: 'Private work files on your account', group: 'tools' },
  { id: 'workforce', name: 'AI Workforce', detail: 'Guardian + agents: briefings from your Work data', group: 'tools' },
  { id: 'employer', name: 'Employer / HR', detail: 'Your employer, HR contact and HR portal link', group: 'connect' },
  { id: 'import', name: 'Import Work Info', detail: 'Bring in a schedule from a .ics or .csv file', group: 'connect' },
  { id: 'setup', name: 'Set Up Manually', detail: 'Add your job, then your shifts', group: 'connect' },
];

export function workTool(id: unknown) {
  return WORK_TOOLS.find(tool => tool.id === id) ?? null;
}

/** "1,234.56" or "$45" to integer cents. Null when it is not a positive amount with at most two decimals. */
export function parseCadToCents(input: string): number | null {
  const text = input.replace(/[\s$,]/g, '').replace(/CAD$/i, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) return null;
  const [dollars, cents = ''] = text.split('.');
  const value = Number(dollars) * 100 + Number((cents + '00').slice(0, 2));
  return value > 0 ? value : null;
}

export function formatCad(cents: number): string {
  const whole = Math.abs(Math.trunc(cents));
  const dollars = String(Math.floor(whole / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (cents < 0 ? '-' : '') + '$' + dollars + '.' + String(whole % 100).padStart(2, '0') + ' CAD';
}

export function formatHours(minutes: number): string {
  return Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0') + ' min';
}

/** "9:30", "09:30", "9:30 pm" to 24-hour "HH:MM". Null when it is not a clock time. */
export function parseClock(input: string): string | null {
  const match = /^(\d{1,2}):(\d{2})\s*(am|pm)?$/i.exec(input.trim());
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]), half = match[3]?.toLowerCase();
  if (half) { if (hour < 1 || hour > 12) return null; hour = hour % 12 + (half === 'pm' ? 12 : 0); }
  if (hour > 23 || minute > 59) return null;
  return String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0');
}

export function isIsoDay(input: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input)) return false;
  const [y, m, d] = input.split('-').map(Number), date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function localToday(now: Date = new Date()): string {
  return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
}

const SERVER_MESSAGES: Record<string, string> = {
  shift_already_exists: 'That shift is already in your schedule.',
  invalid_shift_time: 'Use a date like 2026-12-07 and times like 09:00.',
  invalid_finance_entry: 'Enter a date and an amount greater than zero.',
  unsupported_document_type: 'That file type is not accepted here.',
  document_content_does_not_match_type: 'The file does not match its type.',
  document_too_large: 'Files can be up to 5 MB.',
  document_storage_full: 'Your document space is full. Remove a file first.',
  import_needs_ics_or_csv: 'Choose a calendar export (.ics) or a spreadsheet export (.csv).',
  import_too_large: 'Import files can be up to 1 MB.',
  import_must_be_utf8_text: 'That file is not readable text.',
  csv_needs_date_start_end_columns: 'The CSV needs date, start and end columns.',
  hr_portal_must_be_https_link: 'The HR portal link must start with https://',
  invalid_hr_contact_email: 'Check the HR contact email.',
  employer_required: 'Enter your employer.',
  portal_access_denied: 'STAAR Work access is switched off in your privacy settings.',
  rate_limited: 'Too many changes at once. Try again in a little while.',
};

export function workMessage(detail: unknown, fallback: string): string {
  return typeof detail === 'string' && SERVER_MESSAGES[detail] ? SERVER_MESSAGES[detail] : fallback;
}
