export interface PersonaSkillGeneratePayload {
  sessionId: string
  displayName?: string
  avatarUrl?: string
  outputDir?: string
  maxMessages?: number
  dateRange?: {
    startTimestamp?: number
    endTimestamp?: number
  }
}

export interface PersonaSkillSourceSummary {
  totalFetchedMessages: number
  sampledMessages: number
  contactMessageCount: number
  selfMessageCount: number
  startTimestamp?: number
  endTimestamp?: number
  model: string
}

export interface PersonaProfile {
  version: '1.0'
  generatedAt: string
  subject: {
    sessionId: string
    displayName: string
  }
  summary: {
    oneLine: string
    portrait: string
  }
  companionshipProfile: {
    speakingStyle: string[]
    emotionalPatterns: string[]
    comfortStyle: string[]
    catchphrases: string[]
    relationshipSignals: string[]
  }
  decisionProfile: {
    values: string[]
    preferences: string[]
    heuristics: string[]
    workStyle: string[]
    dislikes: string[]
  }
  interactionRules: {
    do: string[]
    dont: string[]
    topicSuggestions: string[]
    conflictHandling: string[]
    uncertaintyHandling: string[]
  }
  boundaries: string[]
  evidence: string[]
  uncertaintyNotes: string[]
}

export interface PersonaSkillFiles {
  profileJsonPath: string
  profileMarkdownPath: string
  skillMarkdownPath: string
  manifestPath: string
  sourceSummaryPath: string
}

export interface PersonaSkillGenerateResult {
  success: boolean
  outputDir?: string
  files?: PersonaSkillFiles
  profile?: PersonaProfile
  sourceSummary?: PersonaSkillSourceSummary
  warning?: string
  error?: string
}
