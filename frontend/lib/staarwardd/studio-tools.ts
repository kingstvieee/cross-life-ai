/** DIGGITSTAAR AI Content Studio tools (B258). Names are exactly the ones on the locked DIGGITSTAAR studio artwork. */
export type StudioToolId = 'gmail' | 'video' | 'images' | 'scripts' | 'voice' | 'brand' | 'campaign' | 'editor' | 'workflow' | 'leads'
  | 'integrations' | 'dashboard' | 'projects' | 'workload' | 'calendar' | 'assets' | 'analytics' | 'team' | 'website';
export type StudioGroup = 'gmail' | 'create' | 'production' | 'studio';

export const STUDIO_GROUPS: ReadonlyArray<{ id: StudioGroup; name: string }> = [
  { id: 'gmail', name: 'Gmail Connect' },
  { id: 'create', name: 'AI Content Creation' },
  { id: 'production', name: 'Production' },
  { id: 'studio', name: 'Studio' },
];

export const STUDIO_TOOLS: ReadonlyArray<{ id: StudioToolId; name: string; detail: string; group: StudioGroup }> = [
  { id: 'gmail', name: 'Gmail Connect', detail: 'Inbox, Client Requests, Projects & Briefs, Collaborations and Opportunities: label counts only, read-only', group: 'gmail' },
  { id: 'video', name: 'Generate Video', detail: 'A saved production spec from your script and brand, ready for a render provider', group: 'create' },
  { id: 'images', name: 'Generate Images', detail: 'A saved image spec with sizes, count and brand palette', group: 'create' },
  { id: 'scripts', name: 'Write Scripts', detail: 'Short-form scripts timed beat by beat, with captions to download', group: 'create' },
  { id: 'voice', name: 'Voice & Narration', detail: 'Narration timing and a spoken preview on this device', group: 'create' },
  { id: 'brand', name: 'Design & Brand', detail: 'Your brand kit: colours, fonts, website and contrast checks', group: 'create' },
  { id: 'campaign', name: 'Campaign Builder', detail: 'A posting schedule and cost per video in Canadian dollars', group: 'create' },
  { id: 'editor', name: 'Edit & Animate', detail: 'Projects in the edit stage and each script on a timeline', group: 'production' },
  { id: 'workflow', name: 'Project Workflow', detail: 'Brief & Prep, Content Creation, Edit & Animate, Client Review, Deliver & Archive', group: 'production' },
  { id: 'leads', name: 'Leads & Opportunities', detail: 'New Leads, Active Opportunities, Proposals Sent, In Negotiation', group: 'production' },
  { id: 'integrations', name: 'Tools & Integrations', detail: 'What is connected, what exports a file, and what is not linked yet', group: 'production' },
  { id: 'dashboard', name: 'Dashboard', detail: 'Today across projects, leads, posts and team', group: 'studio' },
  { id: 'projects', name: 'Projects', detail: 'Client projects, fees in CAD, due dates and owners', group: 'studio' },
  { id: 'workload', name: 'Workload', detail: 'Hours this week against each person’s capacity', group: 'studio' },
  { id: 'calendar', name: 'Calendar', detail: 'Due dates and scheduled posts', group: 'studio' },
  { id: 'assets', name: 'Assets', detail: 'Studio images, video, audio and caption files on your account', group: 'studio' },
  { id: 'analytics', name: 'Analytics', detail: 'Revenue, pipeline, win rate and on-time delivery from your studio data', group: 'studio' },
  { id: 'team', name: 'Team', detail: 'Who is in the studio and their weekly capacity', group: 'studio' },
  { id: 'website', name: 'Visit DIGGITSTAAR.com', detail: 'Your studio website, from Design & Brand', group: 'studio' },
];

export function studioTool(id: unknown) {
  return STUDIO_TOOLS.find(tool => tool.id === id) ?? null;
}

export const STUDIO_STAGES = ['Brief & Prep', 'Content Creation', 'Edit & Animate', 'Client Review', 'Deliver & Archive'] as const;
export const LEAD_ROWS = ['New Leads', 'Active Opportunities', 'Proposals Sent', 'In Negotiation'] as const;
export const PLATFORMS = { tiktok: 'TikTok', reels: 'Instagram Reels', shorts: 'YouTube Shorts', linkedin: 'LinkedIn', youtube: 'YouTube' } as const;
export type Platform = keyof typeof PLATFORMS;

/** Seconds as "0:03.5". */
export function clockSeconds(seconds: number): string {
  const whole = Math.floor(seconds), tenths = Math.round((seconds - whole) * 10);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0') + (tenths ? '.' + tenths : '');
}

/** "#d4af37" or "d4af37" to "#D4AF37"; null when it is not a six-digit hex colour. */
export function normalizeHex(input: string): string | null {
  const text = input.trim().replace(/^#?/, '#');
  return /^#[0-9a-f]{6}$/i.test(text) ? text.toUpperCase() : null;
}

/** Whole hours from "12" or "12 h"; null otherwise. */
export function parseHours(input: string, max = 2000): number | null {
  const text = input.trim().replace(/\s*h(ours?)?$/i, '');
  if (!/^\d{1,4}$/.test(text)) return null;
  const value = Number(text);
  return value <= max ? value : null;
}

const SERVER_MESSAGES: Record<string, string> = {
  invalid_script_duration: 'Choose 15, 30, 45 or 60 seconds.',
  invalid_platform: 'Choose a platform.',
  script_needs_title_hook_and_cta: 'A script needs a title, a hook and a call to action.',
  invalid_job_option: 'Check the format and resolution.',
  video_needs_prompt_or_script: 'Describe the video or choose one of your scripts.',
  image_needs_prompt: 'Describe the images.',
  invalid_image_count: 'Choose between 1 and 12 images.',
  invalid_video_duration: 'A video runs 5 to 180 seconds.',
  invalid_colour: 'Colours are six-digit hex codes like #D4AF37.',
  website_must_be_https_link: 'The website must start with https://',
  brand_name_required: 'Enter the brand name.',
  invalid_campaign_option: 'Choose at least one platform.',
  invalid_start_date: 'Use a start date like 2026-12-07.',
  invalid_video_count: 'A campaign has 1 to 200 videos.',
  invalid_posting_rate: 'Post 1 to 14 times a week.',
  invalid_budget: 'Enter the budget in dollars.',
  title_required: 'Enter a title.',
  name_required: 'Enter a name.',
  invalid_due_date: 'Use a due date like 2026-12-20.',
  invalid_fee: 'Enter the fee in dollars.',
  invalid_hours: 'Enter whole hours.',
  invalid_deliverables: 'Enter how many deliverables (1 to 500).',
  unknown_team_member: 'Choose someone on your team.',
  invalid_capacity: 'Weekly capacity is 1 to 80 hours.',
  invalid_email: 'Check the email address.',
  invalid_lead_option: 'Check the lead source and stage.',
  lead_cannot_be_converted: 'This lead is lost or already a project.',
  no_stage_that_way: 'The project is already at that end of the workflow.',
  unsupported_asset_type: 'That file type is not accepted here.',
  asset_content_does_not_match_type: 'The file does not match its type.',
  asset_too_large: 'Files can be up to 12 MB.',
  asset_storage_full: 'Your asset space is full. Remove a file first.',
  invalid_pace: 'Choose a pace between 110 and 200 words a minute.',
  provider_app_not_configured: 'Gmail needs the studio’s Google app registration on the server before connecting.',
  provider_vault_not_configured: 'Gmail needs the studio’s Google app registration on the server before connecting.',
  consent_not_finished_or_expired: 'Finish Google’s permission screen first, or start again.',
  provider_reconnect_required: 'Gmail access expired or was removed. Connect again.',
  provider_not_connected: 'Gmail is not connected yet.',
  provider_read_unavailable: 'Gmail did not answer. Try again in a moment.',
  rate_limited: 'Too many changes at once. Try again in a little while.',
};

export function studioMessage(detail: unknown, fallback: string): string {
  return typeof detail === 'string' && SERVER_MESSAGES[detail] ? SERVER_MESSAGES[detail] : fallback;
}
