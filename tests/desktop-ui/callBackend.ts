import type {
  InterviewBundle, InterviewCriterion, InterviewParticipant, InterviewParticipantRole, InterviewTranscriptSegment,
  TutoringPeer, TutoringSessionInfo, TutoringSessionStatus,
} from '@/types'
import type { PanelInterview } from '@/composables/usePanel'
import type { SettingEntry } from '@/composables/useSettings'

/** Whose call the fixture opens: the person's own interview, or a seat on an organisation's panel. */
export type CallSeat = 'own' | 'panel'

/** One person in the fake call. The first is this device. */
export interface CallParticipant {
  id: string
  /** The room's id for them (`self` for this device). */
  nodeId: string
  name: string
  role: InterviewParticipantRole
  /** Their placeholder video is on. */
  video: boolean
  /** Their microphone is on. */
  micOn: boolean
  /** They are speaking now. */
  speaking: boolean
}

export interface CallScenario {
  lobby?: boolean
  seat: CallSeat
  /** People in the call, this device included. */
  people: number
  /** Transcript segments already said. */
  transcript: number
  collapsed?: boolean
  voiceChecks?: boolean
}

const NAMES = ['Priya Raman', 'Jordan Ellis', 'Amara Okafor', 'Kenji Watanabe', 'Lucía Romero', 'Tomas Novak']

/** The people in a scenario's call: this device's interviewer first, then the candidate, then observers. */
export function callParticipants(scenario: CallScenario): CallParticipant[] {
  return Array.from({ length: Math.max(scenario.people, 1) }, (_, index) => ({
    id: `participant-${index + 1}`,
    nodeId: index === 0 ? 'self' : `node-${index + 1}`,
    name: NAMES[index % NAMES.length]!,
    role: index === 0 ? 'interviewer' : index === 1 ? 'candidate' : 'observer',
    video: true,
    micOn: index !== 2,
    speaking: index === 1,
  }))
}

/**
 * A live interview call over a fake host, for the interviewer's page
 * (`/interviews/:id`) and a panel seat (`/panel/:id`): a live interview
 * bundle, a panel seat whose room is open, and a tutoring room this device
 * is already in, with the participants as its peers.
 *
 * The fake room channel is the host's event stream: `room.emit` delivers a
 * `tutoring:*` event to the page's listeners, and `room.showVideo` sends each
 * participant's placeholder frame. No command here opens a camera, a
 * microphone, a room or a network connection; the commands that would are
 * recorded in `forbidden` and refused. Unknown commands are recorded in
 * `unexpected`, then answered with an empty list (`list_*`, `*_list`) or null.
 */
export function callBackend(scenario: CallScenario) {
  const people = callParticipants(scenario)
  const sessionId = scenario.seat === 'panel' ? 'seat-fixture' : 'interview-fixture'
  const roomId = 'room-fixture'
  const created = '2026-12-05T09:00:00Z'
  const startedAt = Date.parse('2026-12-05T09:30:00Z')

  const participants: InterviewParticipant[] = people.map(person => ({
    id: person.id, session_id: sessionId, peer_id: person.nodeId === 'self' ? null : person.nodeId,
    display_name: person.name, role: person.role, pseudonym: `P${person.id.slice(-1)}`,
    consent_transcription: true, consent_audio_recording: false, consent_video_recording: false,
    ...(person.role === 'candidate' && scenario.voiceChecks ? { consent_voice: true } : {}),
    consent_sentinel: false, consent_camera: false, consented_at: created, revoked_at: null,
  }))
  const criteria: InterviewCriterion[] = ['System design', 'Communication', 'Testing habits'].map((label, position) => ({
    id: `criterion-${position + 1}`, session_id: sessionId, label, position, status: 'not_covered', notes: null, follow_ups: [],
  }))
  const speakers = participants.slice(0, 2)
  const transcript: InterviewTranscriptSegment[] = Array.from({ length: scenario.transcript }, (_, index) => {
    const speaker = speakers[index % speakers.length]!
    return {
      id: `segment-${index + 1}`, session_id: sessionId, participant_id: speaker.id, speaker_label: speaker.display_name,
      text: `Segment ${index + 1}: I would split the service so each part owns its data, then measure where the latency goes before changing anything else.`,
      start_ms: index * 15_000, end_ms: index * 15_000 + 12_000, is_final: true, confidence: 0.92, source: 'manual', created_at: created,
    }
  })
  const bundle: InterviewBundle = {
    session: {
      id: sessionId, title: scenario.seat === 'panel' ? 'Backend engineer panel' : 'Backend engineer interview',
      objective: 'Structured interview', role_assessment_id: null, tutoring_session_id: scenario.lobby ? null : roomId, status: scenario.lobby ? 'ready' : 'live',
      duration_minutes: 45, retention_days: 30, record_audio: false, record_video: false, sentinel_enabled: false,
      integrity_session_id: null, summary: null, conclusion: null, created_at: created,
      started_at: scenario.lobby ? null : new Date(startedAt).toISOString(), ended_at: null, expires_at: '2027-01-04T09:00:00Z',
    },
    participants, criteria, transcript, notes: [], followups: [],
  }

  const panel: PanelInterview | null = scenario.seat === 'panel'
    ? {
        interviewId: 'cloud-interview-fixture', organization: 'Fixture Labs', orgDomain: 'fixture.example', roleLabel: 'Backend engineer',
        status: 'accepted', chosenSlot: startedAt / 1000, candidate: { did: 'did:key:candidate-fixture', displayName: people[1]?.name ?? null },
        criteria: criteria.map(item => item.label), me: { id: 'panelist-1', name: people[0]!.name },
        panel: people.filter(person => person.role !== 'candidate').map((person, index) => ({ id: `panelist-${index + 1}`, name: person.name })),
        room: {
          ticket: scenario.lobby ? null : 'ticket-fixture', openingId: scenario.lobby ? null : 'opening-fixture', eventId: null,
          openedAt: scenario.lobby ? null : created, expiresAt: null, live: !scenario.lobby,
        },
        candidateEvidence: [], integrity: null,
      }
    : null

  const peers = (): TutoringPeer[] => people.slice(1).map(person => ({
    node_id: person.nodeId, display_name: person.name, broadcasts: person.video ? ['video', 'audio'] : ['audio'], connected: true,
  }))
  let inRoom = !scenario.lobby
  const self = people[0]!
  // The camera is published but has no system name, so the page keeps the
  // room's self frame and never opens a camera preview of its own.
  const status = (): TutoringSessionStatus => ({
    session_id: roomId, session_title: bundle.session.title, ticket: 'ticket-fixture', peers: peers(),
    video_enabled: self.video, audio_enabled: self.micOn, screen_sharing: false, camera_name: null, started_at: startedAt,
  })
  const room: TutoringSessionInfo = { id: roomId, title: bundle.session.title, ticket: 'ticket-fixture', status: 'active',
    created_at: created, ended_at: null, kind: scenario.seat === 'panel' ? 'interview_panel' : 'interview_assistant', context_id: sessionId }

  const entry = (key: string, kind: SettingEntry['kind'], value: string): SettingEntry => ({
    key, scope: 'sync', category: '', label: key, description: '', kind, default_value: value, current_value: value, is_default: true,
  })
  const settings: SettingEntry[] = [entry('ui.sidebar_collapsed', 'bool', String(!!scenario.collapsed)), entry('ui.sidebar_sections', 'json', '{}')]

  // ── The fake room channel: host events by name ──────────────────────
  const callbacks = new Map<number, (message: unknown) => void>()
  const listeners = new Map<string, number[]>()
  let nextCallback = 1
  function emit(event: string, payload: unknown) {
    for (const id of listeners.get(event) ?? []) callbacks.get(id)?.({ event, id, payload })
  }
  /** Send every participant whose video is on their placeholder frame. */
  function showVideo() {
    for (const person of people) {
      if (person.video) emit('tutoring:video-frame', { node_id: person.nodeId, jpeg_b64: placeholderFrame(person), width: 320, height: 180 })
    }
  }

  const calls: string[] = []
  const unexpected: string[] = []
  const forbidden: string[] = []
  /** Commands that would open a device, a room or the network. */
  const FORBIDDEN = new Set([
    'tutoring_create_room', 'tutoring_join_room', 'tutoring_set_camera', 'tutoring_toggle_screen_share',
    'tutoring_check_devices', 'interview_panel_open', 'interview_panel_set_room', 'p2p_start', 'integrity_start_session',
  ])
  const answers: Record<string, unknown> = {
    get_incompatible_profile_data: null, get_profile_cleanup_required: false, list_profiles: [],
    get_active_profile_id: 'profile-call', get_profile_session_token: 'session-call',
    get_account_status: { roles: ['learner', 'instructor'], activation_state: 'active', is_minor: false },
    p2p_status: { is_running: false, peer_id: null, listening_addresses: [], connected_peers: 0, subscribed_topics: [], nat_status: 'unknown', relay_addresses: [] },
    tutoring_list_devices: {
      audio_inputs: [{ id: 'mic-1', name: 'Fixture microphone', is_default: true }],
      audio_outputs: [{ id: 'out-1', name: 'Fixture speaker', is_default: true }],
      cameras: [{ index: 'front', name: 'Fixture camera' }], selected_audio_input: null, selected_audio_output: null },
    hiring_history: [{ id: 'fixture', directory_url: 'https://fixture.example', kind: 'interview', decision: 'accept',
      organization: 'Fixture Labs', role_label: 'Backend engineer', chosen_slot: startedAt / 1000 }],
    hiring_interview_room: { directoryUrl: 'https://fixture.example', ticket: null, openedAt: null, integrityCheck: true },
    hiring_interview_integrity_sent: [], tutoring_test_speaker: null, tutoring_open_media_settings: null,
    interview_set_criterion: null, tutoring_list_sessions: scenario.lobby ? [] : [room], tutoring_send_chat: null, tutoring_send_transcript: null, tutoring_send_interview_signal: null,
    tutoring_diagnostics: null, interview_recommend_followups: [], interview_followups_for_signal: [],
    hydrate_catalog_courses: 0, notifications_unread_count: 0,
  }

  async function invoke(command: string, args?: Record<string, unknown>): Promise<unknown> {
    calls.push(command)
    if (FORBIDDEN.has(command)) {
      forbidden.push(command)
      throw new Error(`The call fixture never runs ${command}`)
    }
    switch (command) {
      case 'plugin:event|listen': {
        const { event, handler } = args as { event: string, handler: number }
        listeners.set(event, [...(listeners.get(event) ?? []), handler])
        return handler
      }
      case 'plugin:event|unlisten': {
        const { event, eventId } = args as { event: string, eventId: number }
        listeners.set(event, (listeners.get(event) ?? []).filter(id => id !== eventId))
        return null
      }
      case 'list_settings': return structuredClone(settings)
      case 'set_setting': {
        const found = settings.find(item => item.key === args?.key)
        if (found) found.current_value = String(args?.value)
        return null
      }
      case 'interview_get': return args?.id === sessionId ? structuredClone(bundle) : null
      case 'interview_panel_status':
        if (!panel) throw new Error('not a panel interview')
        return structuredClone(panel)
      case 'tutoring_status': return inRoom ? status() : null
      case 'tutoring_leave_room':
        inRoom = false
        return null
      case 'interview_set_status':
        if (args?.id !== sessionId || args.status !== 'completed') throw new Error('Unexpected interview transition')
        bundle.session.status = 'completed'
        return structuredClone(bundle)
      case 'interview_generate_summary': return 'Fixture review'
      case 'tutoring_peers': return peers()
      case 'tutoring_toggle_audio': self.micOn = Boolean(args?.enable); return self.micOn
      case 'tutoring_toggle_video': self.video = Boolean(args?.enable); return self.video
    }
    if (command in answers) return structuredClone(answers[command])
    unexpected.push(command)
    return command.startsWith('list_') || command.endsWith('_list') ? [] : null
  }

  return {
    sessionId,
    /** The page this scenario's call is on. */
    path: `${scenario.seat === 'panel' ? '/panel' : '/interviews'}/${sessionId}`,
    people,
    invoke,
    transformCallback(callback?: (message: unknown) => void) {
      const id = nextCallback++
      if (callback) callbacks.set(id, callback)
      return id
    },
    unregisterCallback: (id: number) => callbacks.delete(id),
    unregisterListener: (event: string, id: number) => {
      listeners.set(event, (listeners.get(event) ?? []).filter(item => item !== id))
    },
    room: { emit, showVideo },
    calls,
    unexpected,
    forbidden,
  }
}

const COLOURS = ['#2f5d50', '#5b3f8c', '#8c4a2f', '#2f4f8c', '#6b6b2f', '#8c2f5d']

/** A still frame for a participant's video: their colour and initials, as base64 JPEG. */
function placeholderFrame(person: CallParticipant): string {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 180
  const context = canvas.getContext('2d')!
  context.fillStyle = COLOURS[Number(person.id.slice(-1)) % COLOURS.length]!
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#ffffff'
  context.font = '600 48px sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(person.name.split(' ').map(part => part[0]).join(''), canvas.width / 2, canvas.height / 2)
  return canvas.toDataURL('image/jpeg', 0.8).replace(/^data:image\/jpeg;base64,/, '')
}
