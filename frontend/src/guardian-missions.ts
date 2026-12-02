type MissionApi = (path: string, init?: RequestInit) => Promise<Response>;

export type MissionAction = 'withdraw' | 'cancel-pending' | 'queue-preview' | 'acknowledge-preview' | 'revise' | 'copy' | 'reschedule-preview';
export type Mission = {
  mission_id: string;
  objective: string;
  success_criteria: string;
  status: string;
  created_at?: string;
  updated_at?: string;
  derived_from?: { mission_id: string; operation: "copy" | "revise" };
  expires_at?: string | null;
  not_before?: string;
  preview_digest?: string;
  preview_readiness?: 'available' | 'disabled' | 'deadline_passed';
  preview_acknowledged_at?: string;
  available_actions?: MissionAction[];
  evidence?: { passed?: boolean; verified_at?: string; result_digest?: string };
};

/** Owner-scoped response fields determine what the detail screen can say.
 * The server's action list, not the readiness label, grants queue access. */
export function canQueuePreview(mission: Mission, now = Date.now()) {
  return mission.status === 'proposed' &&
    mission.preview_readiness === 'available' &&
    Array.isArray(mission.available_actions) &&
    mission.available_actions.includes('queue-preview') &&
    typeof mission.preview_digest === 'string' && /^[0-9a-f]{64}$/.test(mission.preview_digest) &&
    (mission.expires_at == null ||
      (typeof mission.expires_at === 'string' && Number.isFinite(Date.parse(mission.expires_at)) &&
        Date.parse(mission.expires_at) > now));
}

export function missionDetailPresentation(mission: Mission, now = Date.now()) {
  const derived = mission.derived_from;
  const origin = typeof derived?.mission_id === 'string' && derived.mission_id.trim() === derived.mission_id && derived.mission_id.length > 0 &&
    derived.mission_id.length <= 128 && derived.mission_id !== mission.mission_id &&
    (derived.operation === 'copy' || derived.operation === 'revise')
    ? { id: derived.mission_id,
        label: derived.operation === 'copy' ? 'Copied from an earlier mission' : 'Revised from an earlier proposal' }
    : null;
  let preview: string | null = null;
  if (mission.status === 'proposed') {
    if (mission.preview_readiness === 'disabled') preview = 'Preview execution is disabled in this environment.';
    else if (mission.preview_readiness === 'deadline_passed' ||
      (typeof mission.expires_at === 'string' && Date.parse(mission.expires_at) <= now)) preview = 'The proposal deadline has passed. Revise the proposal before scheduling.';
    else if (canQueuePreview(mission, now)) preview = 'Ready to schedule a zero-cost preview.';
    else preview = 'Preview scheduling is not available for this proposal.';
  }
  const passed = mission.evidence?.passed;
  const recordedAt = mission.evidence?.verified_at;
  const verifiedAt = typeof passed === 'boolean' && typeof recordedAt === 'string' &&
    Number.isFinite(Date.parse(recordedAt)) ? recordedAt : undefined;
  return { origin, preview, verifiedAt, verdict: passed === true ? 'passed' as const : passed === false ? 'failed' as const : 'missing' as const,
    verification: passed === true ? 'Verification passed' : passed === false ? 'Verification failed' : 'Not yet verified' };
}

export type MissionDateWindow = { from: string; before: string };
export type MissionDerivation = { id: string; operation: 'revise' | 'copy' };
type ProposalDraft = { objective: string; criteria: string; deadline: string };
type MissionPage = { missions: Mission[]; next_cursor: string | null };
type MissionSummary = { counts: Record<string, number>; total: number };
const BASE = '/api/guardian/missions';

export function optionalMissionTime(value: string) {
  const input = value.trim();
  if (!input) return undefined;
  const match = /^([0-9]{4}-[0-9]{2}-[0-9]{2})T[0-9]{2}:[0-9]{2}(?::[0-9]{2}(?:\.[0-9]+)?)?(?:Z|[+-][0-9]{2}:[0-9]{2})$/.exec(input);
  const timestamp = new Date(input);
  if (!match || !Number.isFinite(timestamp.getTime())) {
    throw new Error('Enter a date and time with a timezone, such as 2026-12-01T14:00:00-05:00.');
  }
  const calendarDate = new Date(match[1] + 'T00:00:00Z');
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== match[1]) {
    throw new Error('Enter a valid calendar date.');
  }
  return timestamp.toISOString();
}

export function missionProposal(draft: ProposalDraft, key: string) {
  const objective = draft.objective.trim();
  const success_criteria = draft.criteria.trim();
  if (!objective || !success_criteria) throw new Error('Enter an objective and success criteria.');
  if (objective.length > 2000 || success_criteria.length > 2000) {
    throw new Error('Keep the objective and success criteria within 2,000 characters each.');
  }
  return { objective, success_criteria, idempotency_key: key, budget_cad: 0,
    expires_at: optionalMissionTime(draft.deadline) };
}

export function mergeMissionPages(previous: Mission[], page: Mission[]) {
  const missions = new Map(previous.map(item => [item.mission_id, item]));
  for (const item of page) missions.set(item.mission_id, item);
  return Array.from(missions.values());
}

const IN_FLIGHT = new Set(['queued', 'leased', 'running', 'verifying', 'retry_wait']);

export function followsMissionStatus(status: string | undefined) {
  return status !== undefined && IN_FLIGHT.has(status);
}

export function updateMissionInPage(previous: Mission[], detail: Mission, status: string) {
  return previous.map(item => item.mission_id === detail.mission_id ? detail : item)
    .filter(item => !status || item.status === status);
}

export type MissionOrder = 'newest' | 'oldest';
export function normalizeMissionSearch(value: string) {
  const term = value.trim();
  if (term.length > 120) throw new Error('Search must be 120 characters or fewer.');
  return term;
}

export function guardianMissionClient(api: MissionApi) {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await api(path, init);
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      if (response.status === 401) throw new Error('Sign in again to open your Guardian missions.');
      if (response.status === 409) throw new Error('The mission state or deadline changed. Refresh and review it.');
      if (response.status === 404 && body?.detail === 'mission_preview_disabled') {
        throw new Error('Preview execution is disabled in this environment.');
      }
      if (response.status === 404) throw new Error('This mission or history page is no longer available.');
      throw new Error(`Guardian could not complete the request (${response.status}).`);
    }
    return response.json() as Promise<T>;
  }

  const missionPath = (id: string) => `${BASE}/${encodeURIComponent(id)}`;
  return {
    list(status: string, after?: string, signal?: AbortSignal, search = '', order: MissionOrder = 'newest', window?: MissionDateWindow) {
      const params = new URLSearchParams({ limit: '15' });
      if (status) params.set('status', status);
      if (after) params.set('after', after);
      const term = normalizeMissionSearch(search);
      if (term) params.set('search', term);
      params.set('order', order);
      if (window?.from) params.set('created_from', window.from);
      if (window?.before) params.set('created_before', window.before);
      return request<MissionPage>(`${BASE}?${params}`, { signal });
    },
    summary(signal?: AbortSignal) {
      return request<MissionSummary>(`${BASE}/summary`, { signal });
    },
    detail(id: string, signal?: AbortSignal) {
      return request<Mission>(missionPath(id), { signal });
    },
    propose(draft: ProposalDraft, key: string, signal?: AbortSignal, origin?: MissionDerivation) {
      const path = origin ? `${missionPath(origin.id)}/derive/${origin.operation}` : BASE;
      return request<{mission_id: string}>(path, {
        method: 'POST', body: JSON.stringify(missionProposal(draft, key)), signal,
      });
    },
    action(mission: Mission, action: Exclude<MissionAction, 'copy' | 'revise'>, schedule = '', signal?: AbortSignal) {
      if (!mission.available_actions?.includes(action)) {
        throw new Error('This action is no longer available. Refresh the mission.');
      }
      let body: string | undefined;
      if (action === 'queue-preview') {
        if (!canQueuePreview(mission)) throw new Error('Refresh the proposal before scheduling the preview.');
        body = JSON.stringify({ proposal_digest: mission.preview_digest, run_at: optionalMissionTime(schedule) });
      }
      if (action === 'reschedule-preview') {
        const start = optionalMissionTime(schedule);
        if (!start || !mission.not_before) throw new Error('Enter a new start time and refresh the current schedule.');
        body = JSON.stringify({ expected_start: mission.not_before, run_at: start });
      }
      return request<unknown>(`${missionPath(mission.mission_id)}/${action}`, { method: 'POST', body, signal });
    },
  };
}
