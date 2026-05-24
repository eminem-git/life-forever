import * as fs from 'fs'
import * as path from 'path'
import * as https from 'https'
import * as http from 'http'
import { URL } from 'url'
import { app } from 'electron'
import { ConfigService } from './config'
import { chatService, type Message } from './chatService'
import { parseJsonObjectResponse } from './personaSkillJson'
import type {
  PersonaProfile,
  PersonaSkillGeneratePayload,
  PersonaSkillGenerateResult,
  PersonaSkillSourceSummary
} from '../../src/types/personaSkill'

const API_TIMEOUT_MS = 60_000
const API_MAX_TOKENS_DEFAULT = 2048
const API_MAX_TOKENS_MIN = 1
const API_MAX_TOKENS_MAX = 2_000_000
const RECENT_MESSAGE_LIMIT = 1200
const CHUNK_SIZE = 200
const RECENT_SAMPLE_COUNT = 180
const OLDER_SAMPLE_COUNT = 72
const PROFILE_OUTPUT_MIN_TOKENS = 2400
const PROFILE_OUTPUT_MAX_TOKENS = 8192
const PROFILE_REPAIR_MIN_TOKENS = 1800
const PROFILE_REPAIR_MAX_TOKENS = 4096
const SKILL_OUTPUT_MIN_TOKENS = 1800
const SKILL_OUTPUT_MAX_TOKENS = 8192

class PersonaProfileParseError extends Error {
  raw: string

  constructor(message: string, raw: string) {
    super(message)
    this.name = 'PersonaProfileParseError'
    this.raw = raw
  }
}

function buildApiUrl(baseUrl: string, suffixPath: string): string {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '')
  const suffix = suffixPath.startsWith('/') ? suffixPath : `/${suffixPath}`
  return `${base}${suffix}`
}

function normalizeApiMaxTokens(value: unknown): number {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return API_MAX_TOKENS_DEFAULT
  return Math.min(API_MAX_TOKENS_MAX, Math.max(API_MAX_TOKENS_MIN, Math.floor(numeric)))
}

function clampTokenBudget(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(value)))
}

function looksTruncatedJson(raw: string): boolean {
  const text = String(raw || '').trim()
  if (!text) return false
  const lastChar = text[text.length - 1]
  if (lastChar === '{' || lastChar === '[' || lastChar === ',' || lastChar === ':' || lastChar === '“' || lastChar === '"') {
    return true
  }

  let braceDepth = 0
  let bracketDepth = 0
  let inString = false
  let escaped = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === '\\') {
        escaped = true
      } else if (char === '"') {
        inString = false
      }
      continue
    }

    if (char === '"') {
      inString = true
      continue
    }
    if (char === '{') braceDepth += 1
    if (char === '}') braceDepth -= 1
    if (char === '[') bracketDepth += 1
    if (char === ']') bracketDepth -= 1
  }

  return inString || braceDepth > 0 || bracketDepth > 0
}

function callApi(
  apiBaseUrl: string,
  apiKey: string,
  model: string,
  messages: Array<{ role: string; content: string }>,
  timeoutMs: number,
  maxTokens: number,
  responseFormat: 'text' | 'json_object' = 'text'
): Promise<string> {
  return new Promise((resolve, reject) => {
    let endpoint: URL
    try {
      endpoint = new URL(buildApiUrl(apiBaseUrl, '/chat/completions'))
    } catch {
      reject(new Error('AI API 地址无效'))
      return
    }

    const body = JSON.stringify({
      model,
      messages,
      max_tokens: normalizeApiMaxTokens(maxTokens),
      temperature: 0.4,
      stream: false,
      response_format: responseFormat === 'json_object'
        ? { type: 'json_object' }
        : { type: 'text' }
    })

    const options = {
      hostname: endpoint.hostname,
      port: endpoint.port || (endpoint.protocol === 'https:' ? 443 : 80),
      path: endpoint.pathname + endpoint.search,
      method: 'POST' as const,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body).toString(),
        Authorization: `Bearer ${apiKey}`
      }
    }

    const requester = endpoint.protocol === 'https:' ? https.request : http.request
    const req = requester(options, (res) => {
      let data = ''
      res.on('data', (chunk) => { data += chunk })
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data)
          const content = parsed?.choices?.[0]?.message?.content
          if (typeof content === 'string' && content.trim()) {
            resolve(content.trim())
            return
          }
          reject(new Error(`AI 返回格式异常: ${data.slice(0, 240)}`))
        } catch {
          reject(new Error(`AI 返回不是合法 JSON: ${data.slice(0, 240)}`))
        }
      })
    })

    req.setTimeout(timeoutMs, () => {
      req.destroy()
      reject(new Error('AI 请求超时'))
    })
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

function sanitizeFileName(value: string): string {
  return String(value || '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'persona-skill'
}

function formatTimestampForDir(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = `${date.getMonth() + 1}`.padStart(2, '0')
  const d = `${date.getDate()}`.padStart(2, '0')
  const hh = `${date.getHours()}`.padStart(2, '0')
  const mm = `${date.getMinutes()}`.padStart(2, '0')
  const ss = `${date.getSeconds()}`.padStart(2, '0')
  return `${y}${m}${d}-${hh}${mm}${ss}`
}

function formatIso(value?: number): string | undefined {
  if (!Number.isFinite(value) || Number(value) <= 0) return undefined
  return new Date(Number(value) * 1000).toISOString()
}

function normalizeMessageText(message: Message): string {
  const raw = String(message.parsedContent || message.content || message.rawContent || '').trim()
  if (!raw) {
    switch (message.localType) {
      case 3: return '[图片]'
      case 34: return '[语音]'
      case 43: return '[视频]'
      case 47: return '[表情]'
      case 49: return '[链接/文件]'
      default: return '[空消息]'
    }
  }

  return raw
    .replace(/\s+/g, ' ')
    .replace(/[\u0000-\u0008\u000B-\u001F]/g, '')
    .slice(0, 220)
}

function formatConversationLine(message: Message, displayName: string): string {
  const timestamp = Number(message.createTime || 0) > 0
    ? new Date(Number(message.createTime) * 1000).toISOString()
    : ''
  const speaker = message.isSend === 1 ? '我' : displayName
  return `${timestamp} | ${speaker}: ${normalizeMessageText(message)}`
}

function evenlySample<T>(items: T[], count: number): T[] {
  if (count <= 0 || items.length <= count) return items.slice()
  const step = items.length / count
  const output: T[] = []
  for (let index = 0; index < count; index += 1) {
    const target = Math.min(items.length - 1, Math.floor(index * step))
    output.push(items[target])
  }
  return output
}

function buildMessageSample(messages: Message[], displayName: string): Message[] {
  if (messages.length <= RECENT_SAMPLE_COUNT) return messages.slice()
  const recent = messages.slice(-RECENT_SAMPLE_COUNT)
  const older = messages.slice(0, Math.max(0, messages.length - RECENT_SAMPLE_COUNT))
  const sampledOlder = evenlySample(older, OLDER_SAMPLE_COUNT)
  const merged = [...sampledOlder, ...recent]
  merged.sort((left, right) => {
    const timeDelta = Number(left.createTime || 0) - Number(right.createTime || 0)
    if (timeDelta !== 0) return timeDelta
    return Number(left.localId || 0) - Number(right.localId || 0)
  })
  return merged.filter((message, index) => {
    if (index === 0) return true
    return formatConversationLine(message, displayName) !== formatConversationLine(merged[index - 1], displayName)
  })
}

function coerceStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .slice(0, 12)
}

function normalizePersonaProfile(raw: unknown, sessionId: string, displayName: string): PersonaProfile {
  const source = (raw && typeof raw === 'object') ? raw as Record<string, any> : {}
  const now = new Date().toISOString()
  return {
    version: '1.0',
    generatedAt: String(source.generatedAt || now),
    subject: {
      sessionId,
      displayName
    },
    summary: {
      oneLine: String(source.summary?.oneLine || `${displayName}是一个值得长期记忆的人。`).trim(),
      portrait: String(source.summary?.portrait || '').trim()
    },
    companionshipProfile: {
      speakingStyle: coerceStringArray(source.companionshipProfile?.speakingStyle),
      emotionalPatterns: coerceStringArray(source.companionshipProfile?.emotionalPatterns),
      comfortStyle: coerceStringArray(source.companionshipProfile?.comfortStyle),
      catchphrases: coerceStringArray(source.companionshipProfile?.catchphrases),
      relationshipSignals: coerceStringArray(source.companionshipProfile?.relationshipSignals)
    },
    decisionProfile: {
      values: coerceStringArray(source.decisionProfile?.values),
      preferences: coerceStringArray(source.decisionProfile?.preferences),
      heuristics: coerceStringArray(source.decisionProfile?.heuristics),
      workStyle: coerceStringArray(source.decisionProfile?.workStyle),
      dislikes: coerceStringArray(source.decisionProfile?.dislikes)
    },
    interactionRules: {
      do: coerceStringArray(source.interactionRules?.do),
      dont: coerceStringArray(source.interactionRules?.dont),
      topicSuggestions: coerceStringArray(source.interactionRules?.topicSuggestions),
      conflictHandling: coerceStringArray(source.interactionRules?.conflictHandling),
      uncertaintyHandling: coerceStringArray(source.interactionRules?.uncertaintyHandling)
    },
    boundaries: coerceStringArray(source.boundaries),
    evidence: coerceStringArray(source.evidence),
    uncertaintyNotes: coerceStringArray(source.uncertaintyNotes)
  }
}

function renderMarkdownProfile(profile: PersonaProfile, summary: PersonaSkillSourceSummary): string {
  const section = (title: string, lines: string[]): string => {
    const safeLines = lines.length > 0 ? lines : ['暂无稳定结论']
    return `## ${title}\n${safeLines.map((line) => `- ${line}`).join('\n')}`
  }

  return [
    `# ${profile.subject.displayName} 人物档案`,
    '',
    `- 生成时间：${profile.generatedAt}`,
    `- 会话 ID：${profile.subject.sessionId}`,
    `- 样本消息：${summary.sampledMessages} / ${summary.totalFetchedMessages}`,
    `- 时间范围：${formatIso(summary.startTimestamp) || '未知'} -> ${formatIso(summary.endTimestamp) || '未知'}`,
    `- 生成模型：${summary.model}`,
    '',
    '## 一句话概括',
    profile.summary.oneLine || '暂无',
    '',
    '## 总体画像',
    profile.summary.portrait || '暂无',
    '',
    section('陪伴型画像 / 说话风格', profile.companionshipProfile.speakingStyle),
    '',
    section('情绪模式', profile.companionshipProfile.emotionalPatterns),
    '',
    section('安慰与陪伴方式', profile.companionshipProfile.comfortStyle),
    '',
    section('口头禅与惯用表达', profile.companionshipProfile.catchphrases),
    '',
    section('关系信号', profile.companionshipProfile.relationshipSignals),
    '',
    section('价值观', profile.decisionProfile.values),
    '',
    section('偏好', profile.decisionProfile.preferences),
    '',
    section('决策启发式', profile.decisionProfile.heuristics),
    '',
    section('做事习惯', profile.decisionProfile.workStyle),
    '',
    section('反感与避雷', profile.decisionProfile.dislikes),
    '',
    section('互动建议', profile.interactionRules.do),
    '',
    section('不建议的互动方式', profile.interactionRules.dont),
    '',
    section('推荐话题', profile.interactionRules.topicSuggestions),
    '',
    section('冲突处理', profile.interactionRules.conflictHandling),
    '',
    section('信息不足时怎么模仿', profile.interactionRules.uncertaintyHandling),
    '',
    section('边界', profile.boundaries),
    '',
    section('证据摘要', profile.evidence),
    '',
    section('不确定点', profile.uncertaintyNotes)
  ].join('\n')
}

function renderFallbackSkill(profile: PersonaProfile, summary: PersonaSkillSourceSummary): string {
  const joinLines = (lines: string[], fallback: string) => (
    lines.length > 0 ? lines.map((line) => `- ${line}`).join('\n') : `- ${fallback}`
  )

  return [
    '---',
    `name: persona-${sanitizeFileName(profile.subject.displayName).toLowerCase().replace(/\s+/g, '-')}`,
    `description: 模拟 ${profile.subject.displayName} 的陪伴风格、决策倾向与互动规则。`,
    '---',
    '',
    `# ${profile.subject.displayName} Persona Skill`,
    '',
    `> 来源：?? 聊天蒸馏，采样 ${summary.sampledMessages}/${summary.totalFetchedMessages} 条消息，适合陪伴对话与建议模拟。`,
    '',
    '## Role',
    `你需要在对话中尽量贴近 ${profile.subject.displayName} 的表达习惯、价值判断和互动方式。`,
    profile.summary.portrait || profile.summary.oneLine,
    '',
    '## Voice',
    joinLines(profile.companionshipProfile.speakingStyle, '保持自然、口语化、温和的表达。'),
    '',
    '## Emotional Patterns',
    joinLines(profile.companionshipProfile.emotionalPatterns, '优先给出稳定、真诚的情绪回应。'),
    '',
    '## Comfort Style',
    joinLines(profile.companionshipProfile.comfortStyle, '安慰时先共情，再给出轻量建议。'),
    '',
    '## Catchphrases',
    joinLines(profile.companionshipProfile.catchphrases, '适度保留熟悉感，不要机械重复。'),
    '',
    '## Values And Decisions',
    joinLines(profile.decisionProfile.values, '尽量做出稳妥、尊重关系的判断。'),
    '',
    '## Heuristics',
    joinLines(profile.decisionProfile.heuristics, '建议先理解真实处境，再给出具体可执行建议。'),
    '',
    '## Interaction Do',
    joinLines(profile.interactionRules.do, '保持具体、真诚、贴近关系现场。'),
    '',
    '## Interaction Dont',
    joinLines(profile.interactionRules.dont, '不要生硬模仿，不要过度自信编造。'),
    '',
    '## Conflict Handling',
    joinLines(profile.interactionRules.conflictHandling, '先缓和情绪，再讨论事实和下一步。'),
    '',
    '## Uncertainty Handling',
    joinLines(profile.interactionRules.uncertaintyHandling, '当证据不足时，用更保守、更温和的措辞。'),
    '',
    '## Boundaries',
    joinLines(profile.boundaries, '不要虚构这个人从未表现过的强烈立场。'),
    '',
    '## Suggested Topics',
    joinLines(profile.interactionRules.topicSuggestions, '从你们关系里更自然、熟悉的话题切入。')
  ].join('\n')
}

class PersonaSkillService {
  private readonly config = ConfigService.getInstance()

  private getSharedAiConfig(): { apiBaseUrl: string; apiKey: string; model: string; maxTokens: number } {
    return {
      apiBaseUrl: String(this.config.get('aiModelApiBaseUrl') || '').trim(),
      apiKey: String(this.config.get('aiModelApiKey') || '').trim(),
      model: String(this.config.get('aiModelApiModel') || 'gpt-4o-mini').trim() || 'gpt-4o-mini',
      maxTokens: normalizeApiMaxTokens(this.config.get('aiModelApiMaxTokens'))
    }
  }

  private getProfileTokenBudget(config: { maxTokens: number }): number {
    return clampTokenBudget(Math.max(config.maxTokens * 2, PROFILE_OUTPUT_MIN_TOKENS), PROFILE_OUTPUT_MIN_TOKENS, PROFILE_OUTPUT_MAX_TOKENS)
  }

  private getRepairTokenBudget(config: { maxTokens: number }): number {
    return clampTokenBudget(Math.max(config.maxTokens * 2, PROFILE_REPAIR_MIN_TOKENS), PROFILE_REPAIR_MIN_TOKENS, PROFILE_REPAIR_MAX_TOKENS)
  }

  private getSkillTokenBudget(config: { maxTokens: number }): number {
    return clampTokenBudget(Math.max(config.maxTokens, SKILL_OUTPUT_MIN_TOKENS), SKILL_OUTPUT_MIN_TOKENS, SKILL_OUTPUT_MAX_TOKENS)
  }

  private async collectMessages(
    sessionId: string,
    maxMessages: number,
    dateRange?: { startTimestamp?: number; endTimestamp?: number }
  ): Promise<Message[]> {
    const messages: Message[] = []
    let offset = 0
    let hasMore = true
    const startTime = Number(dateRange?.startTimestamp || 0)
    const endTime = Number(dateRange?.endTimestamp || 0)

    while (hasMore && messages.length < maxMessages) {
      const chunkLimit = Math.min(CHUNK_SIZE, maxMessages - messages.length)
      const result = await chatService.getMessages(sessionId, offset, chunkLimit, startTime, endTime)
      if (!result.success) {
        throw new Error(result.error || '读取聊天记录失败')
      }
      const chunk = Array.isArray(result.messages) ? result.messages : []
      if (chunk.length === 0) break
      messages.push(...chunk)
      hasMore = result.hasMore === true
      offset = Number.isFinite(result.nextOffset) ? Number(result.nextOffset) : offset + chunk.length
    }

    messages.sort((left, right) => {
      const timeDelta = Number(left.createTime || 0) - Number(right.createTime || 0)
      if (timeDelta !== 0) return timeDelta
      return Number(left.localId || 0) - Number(right.localId || 0)
    })
    return messages
  }

  private buildSourceSummary(messages: Message[], sampleMessages: Message[], model: string): PersonaSkillSourceSummary {
    const timestamps = messages
      .map((message) => Number(message.createTime || 0))
      .filter((value) => Number.isFinite(value) && value > 0)
    return {
      totalFetchedMessages: messages.length,
      sampledMessages: sampleMessages.length,
      contactMessageCount: messages.filter((message) => message.isSend !== 1).length,
      selfMessageCount: messages.filter((message) => message.isSend === 1).length,
      startTimestamp: timestamps.length > 0 ? Math.min(...timestamps) : undefined,
      endTimestamp: timestamps.length > 0 ? Math.max(...timestamps) : undefined,
      model
    }
  }

  private async generateProfileAttempt(
    sessionId: string,
    displayName: string,
    sampleMessages: Message[],
    summary: PersonaSkillSourceSummary,
    config: { apiBaseUrl: string; apiKey: string; model: string; maxTokens: number },
    tokenBudget: number
  ): Promise<{ profile: PersonaProfile; raw: string }> {
    const conversationText = sampleMessages.map((message) => formatConversationLine(message, displayName)).join('\n')
    const systemPrompt = [
      '你是一个聊天人物蒸馏器。',
      '你的任务是把聊天记录蒸馏为稳定的人物档案，供后续生成“赛博永生”技能包。',
      '请只输出 JSON，不要输出 Markdown，不要加代码块，不要解释。',
      '不要编造聊天记录里没有充分证据支持的设定；如果证据不足，请放进 uncertaintyNotes。'
    ].join('\n')

    const userPrompt = [
      `目标联系人：${displayName}`,
      `会话 ID：${sessionId}`,
      `样本消息：${summary.sampledMessages} / ${summary.totalFetchedMessages}`,
      `时间范围：${formatIso(summary.startTimestamp) || '未知'} -> ${formatIso(summary.endTimestamp) || '未知'}`,
      '',
      '请基于以下聊天样本，输出一个 JSON 对象，字段必须严格包含：',
      '{',
      '  "generatedAt": "ISO 时间字符串",',
      '  "summary": { "oneLine": "一句话概括", "portrait": "80-180字总体画像" },',
      '  "companionshipProfile": {',
      '    "speakingStyle": ["..."],',
      '    "emotionalPatterns": ["..."],',
      '    "comfortStyle": ["..."],',
      '    "catchphrases": ["..."],',
      '    "relationshipSignals": ["..."]',
      '  },',
      '  "decisionProfile": {',
      '    "values": ["..."],',
      '    "preferences": ["..."],',
      '    "heuristics": ["..."],',
      '    "workStyle": ["..."],',
      '    "dislikes": ["..."]',
      '  },',
      '  "interactionRules": {',
      '    "do": ["..."],',
      '    "dont": ["..."],',
      '    "topicSuggestions": ["..."],',
      '    "conflictHandling": ["..."],',
      '    "uncertaintyHandling": ["..."]',
      '  },',
      '  "boundaries": ["..."],',
      '  "evidence": ["用聊天中可观察到的证据写成短句"],',
      '  "uncertaintyNotes": ["证据不足或需要保守处理的点"]',
      '}',
      '',
      '要求：',
      '- 陪伴型和决策型都要覆盖。',
      '- 列表项尽量具体，避免空话。',
      '- 如果某项不确定，宁可少写，也不要编造。',
      '',
      '聊天样本：',
      conversationText
    ].join('\n')

    const raw = await callApi(
      config.apiBaseUrl,
      config.apiKey,
      config.model,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      API_TIMEOUT_MS,
      tokenBudget,
      'json_object'
    )

    let parsed: unknown
    try {
      parsed = parseJsonObjectResponse(raw).value
    } catch {
      try {
        parsed = await this.repairProfileJson(raw, config)
      } catch {
        throw new PersonaProfileParseError(`人物档案解析失败，模型输出不是合法 JSON：${raw.slice(0, 220)}`, raw)
      }
    }
    return {
      profile: normalizePersonaProfile(parsed, sessionId, displayName),
      raw
    }
  }

  private async generateProfile(
    sessionId: string,
    displayName: string,
    sampleMessages: Message[],
    summary: PersonaSkillSourceSummary,
    config: { apiBaseUrl: string; apiKey: string; model: string; maxTokens: number }
  ): Promise<PersonaProfile> {
    const firstAttempt = await this.generateProfileAttempt(
      sessionId,
      displayName,
      sampleMessages,
      summary,
      config,
      this.getProfileTokenBudget(config)
    )

    if (!looksTruncatedJson(firstAttempt.raw)) {
      return firstAttempt.profile
    }

    const retryPromptSummary: PersonaSkillSourceSummary = {
      ...summary,
      model: `${summary.model} (retry-expanded-output)`
    }

    const secondAttempt = await this.generateProfileAttempt(
      sessionId,
      displayName,
      sampleMessages,
      retryPromptSummary,
      config,
      PROFILE_OUTPUT_MAX_TOKENS
    )

    return secondAttempt.profile
  }

  private async repairProfileJson(
    raw: string,
    config: { apiBaseUrl: string; apiKey: string; model: string; maxTokens: number }
  ): Promise<unknown> {
    const repairedRaw = await callApi(
      config.apiBaseUrl,
      config.apiKey,
      config.model,
      [
        {
          role: 'system',
          content: [
            '你是一个 JSON 修复器。',
            '你的唯一任务是把给定内容修复成一个合法的 JSON 对象。',
            '不要补充解释，不要输出 Markdown，不要包裹代码块，只输出 JSON 对象本身。'
          ].join('\n')
        },
        {
          role: 'user',
          content: [
            '请把下面这段本来应该是人物档案的内容修复成合法 JSON。',
            '保持原有信息，不要凭空添加无依据字段。',
            '',
            raw
          ].join('\n')
        }
      ],
      API_TIMEOUT_MS,
      this.getRepairTokenBudget(config),
      'json_object'
    )

    return parseJsonObjectResponse(repairedRaw).value
  }

  private async generateSkillMarkdown(
    profile: PersonaProfile,
    summary: PersonaSkillSourceSummary,
    config: { apiBaseUrl: string; apiKey: string; model: string; maxTokens: number }
  ): Promise<string> {
    const systemPrompt = [
      '你是一个 Codex skill 文件生成器。',
      '你会把人物档案转换成可直接使用的 SKILL.md。',
      '只输出 SKILL.md 正文，不要解释，不要包裹代码块。'
    ].join('\n')

    const userPrompt = [
      `请把下面这个人物档案转换为一个标准、可复用的 SKILL.md。`,
      `目标人物：${profile.subject.displayName}`,
      `样本消息：${summary.sampledMessages}/${summary.totalFetchedMessages}`,
      '',
      '硬性要求：',
      '- 文件以 YAML frontmatter 开头，至少包含 name 和 description。',
      '- 明确区分 Role、Voice、Values And Decisions、Interaction Rules、Boundaries、Uncertainty Handling。',
      '- 适合“像这个人一样陪伴聊天”和“像这个人一样给建议”两类场景。',
      '- 不要声称绝对等同真人，要保留“基于聊天蒸馏”的边界。',
      '- 语言使用中文。',
      '',
      JSON.stringify(profile, null, 2)
    ].join('\n')

    const raw = await callApi(
      config.apiBaseUrl,
      config.apiKey,
      config.model,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      API_TIMEOUT_MS,
      this.getSkillTokenBudget(config)
    )

    return raw.trim() || renderFallbackSkill(profile, summary)
  }

  private resolveBaseOutputDir(customOutputDir?: string): string {
    const candidate = String(customOutputDir || '').trim()
    if (candidate) return candidate

    const configuredPersonaSkillDir = String(this.config.get('personaSkillOutputPath' as any) || '').trim()
    if (configuredPersonaSkillDir) return configuredPersonaSkillDir

    const configured = String(this.config.get('exportPath') || '').trim()
    if (configured) return path.join(configured, 'persona-skills')

    return path.join(app.getPath('downloads'), '??', 'persona-skills')
  }

  async generate(payload: PersonaSkillGeneratePayload): Promise<PersonaSkillGenerateResult> {
    const sessionId = String(payload?.sessionId || '').trim()
    const requestedDisplayName = String(payload?.displayName || '').trim()
    if (!sessionId) {
      return { success: false, error: '缺少会话 ID' }
    }

    const config = this.getSharedAiConfig()
    if (!config.apiBaseUrl || !config.apiKey) {
      return { success: false, error: '请先在设置中填写通用 AI 模型配置（API 地址和 Key）' }
    }

    try {
      const connected = await chatService.connect()
      if (!connected.success) {
        return { success: false, error: connected.error || '数据库连接失败' }
      }

      const detailResult = await chatService.getSessionDetailFast(sessionId)
      const displayName = String(
        requestedDisplayName
          || detailResult.detail?.displayName
          || detailResult.detail?.remark
          || detailResult.detail?.nickName
          || sessionId
      ).trim()

      const maxMessages = Math.max(200, Math.min(Number(payload?.maxMessages || RECENT_MESSAGE_LIMIT), 3000))
      const messages = await this.collectMessages(sessionId, maxMessages, payload?.dateRange)
      if (messages.length < 20) {
        return { success: false, error: '可用聊天记录太少，暂时无法稳定蒸馏人物档案（至少需要 20 条消息）' }
      }

      const sampleMessages = buildMessageSample(messages, displayName)
      const sourceSummary = this.buildSourceSummary(messages, sampleMessages, config.model)
      const baseOutputDir = this.resolveBaseOutputDir(payload?.outputDir)
      const folderName = `${sanitizeFileName(displayName)}-${sanitizeFileName(sessionId)}-${formatTimestampForDir()}`
      const outputDir = path.join(baseOutputDir, folderName)
      await fs.promises.mkdir(outputDir, { recursive: true })

      let profile: PersonaProfile
      try {
        profile = await this.generateProfile(sessionId, displayName, sampleMessages, sourceSummary, config)
      } catch (error) {
        if (error instanceof PersonaProfileParseError) {
          const rawProfilePath = path.join(outputDir, 'persona-profile.raw.txt')
          const sourceSummaryPath = path.join(outputDir, 'source-summary.json')
          const errorPath = path.join(outputDir, 'persona-profile.parse-error.txt')

          await Promise.all([
            fs.promises.writeFile(rawProfilePath, error.raw, 'utf8'),
            fs.promises.writeFile(sourceSummaryPath, JSON.stringify(sourceSummary, null, 2), 'utf8'),
            fs.promises.writeFile(errorPath, error.message, 'utf8')
          ])

          return {
            success: false,
            error: `${error.message}\n原始输出已保存到：${rawProfilePath}`,
            outputDir
          }
        }
        throw error
      }

      let warning: string | undefined
      let skillMarkdown: string
      try {
        skillMarkdown = await this.generateSkillMarkdown(profile, sourceSummary, config)
      } catch (error) {
        warning = `Skill.md 改用本地模板兜底：${(error as Error).message}`
        skillMarkdown = renderFallbackSkill(profile, sourceSummary)
      }

      const profileJsonPath = path.join(outputDir, 'persona-profile.json')
      const profileMarkdownPath = path.join(outputDir, 'persona-profile.md')
      const skillMarkdownPath = path.join(outputDir, 'SKILL.md')
      const manifestPath = path.join(outputDir, 'skill-manifest.json')
      const sourceSummaryPath = path.join(outputDir, 'source-summary.json')

      await fs.promises.writeFile(profileJsonPath, JSON.stringify(profile, null, 2), 'utf8')
      await fs.promises.writeFile(profileMarkdownPath, renderMarkdownProfile(profile, sourceSummary), 'utf8')
      await fs.promises.writeFile(skillMarkdownPath, skillMarkdown, 'utf8')
      await fs.promises.writeFile(sourceSummaryPath, JSON.stringify(sourceSummary, null, 2), 'utf8')
      await fs.promises.writeFile(manifestPath, JSON.stringify({
        version: 1,
        type: 'weflow-persona-skill',
        generatedAt: profile.generatedAt,
        subject: profile.subject,
        sourceSummary,
        files: {
          profileJsonPath,
          profileMarkdownPath,
          skillMarkdownPath,
          sourceSummaryPath
        }
      }, null, 2), 'utf8')

      return {
        success: true,
        outputDir,
        files: {
          profileJsonPath,
          profileMarkdownPath,
          skillMarkdownPath,
          manifestPath,
          sourceSummaryPath
        },
        profile,
        sourceSummary,
        warning
      }
    } catch (error) {
      return { success: false, error: (error as Error).message || String(error) }
    }
  }
}

export const personaSkillService = new PersonaSkillService()
