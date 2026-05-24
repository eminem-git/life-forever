export type SkillLabSourceKind = 'exported' | 'manual'

export interface SkillLabSkillSummary {
  id: string
  title: string
  folderPath: string
  sourceKind: SkillLabSourceKind
  hasProfile: boolean
  updatedAt: number
  description?: string
}

export interface SkillLabLoadedSkill {
  summary: SkillLabSkillSummary
  skillMarkdown: string
  profileJson?: string
  profileMarkdown?: string
  manifestJson?: string
  sourceSummaryJson?: string
}

export interface SkillLabChatMessage {
  role: 'user' | 'assistant'
  content: string
  timestamp: number
}

export interface SkillLabChatResult {
  success: boolean
  reply?: SkillLabChatMessage
  model?: string
  error?: string
}
