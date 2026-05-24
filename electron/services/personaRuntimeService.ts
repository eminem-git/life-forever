import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import * as https from 'node:https'
import * as http from 'node:http'
import { URL } from 'node:url'
import type {
  SkillLabChatMessage,
  SkillLabChatResult,
  SkillLabLoadedSkill,
  SkillLabSkillSummary,
  SkillLabSourceKind
} from '../../src/types/skillLab'

const API_TIMEOUT_MS = 60_000
const CHAT_OUTPUT_MIN_TOKENS = 1800
const CHAT_OUTPUT_MAX_TOKENS = 8192

function normalizeApiMaxTokens(value: unknown): number {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return 1024
  return Math.min(2_000_000, Math.max(1, Math.floor(numeric)))
}

function clampTokens(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(value)))
}

function buildApiUrl(baseUrl: string, suffixPath: string): string {
  const base = String(baseUrl || '').trim().replace(/\/+$/, '')
  const suffix = suffixPath.startsWith('/') ? suffixPath : `/${suffixPath}`
  return `${base}${suffix}`
}

function stripMarkdownTitle(markdown: string): string | undefined {
  const match = String(markdown || '').match(/^#\s+(.+)$/m)
  return match?.[1]?.trim()
}

function toSafeSkillId(folderPath: string): string {
  return Buffer.from(folderPath, 'utf8').toString('base64url')
}

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath)
    return true
  } catch {
    return false
  }
}

function resolveDownloadsPersonaRoots(): string[] {
  const roots: string[] = []
  let downloadsPath = path.join(process.env.USERPROFILE || process.env.HOME || '.', 'Downloads')
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const electron = require('electron')
    const appPath = electron?.app?.getPath?.('downloads')
    if (typeof appPath === 'string' && appPath.trim()) {
      downloadsPath = appPath
    }
  } catch {
    // Non-electron test context.
  }
  roots.push(path.join(downloadsPath, 'WeFlow', 'persona-skills'))
  return roots
}

function dedupeRoots(roots: string[]): string[] {
  return Array.from(new Set(roots.map((item) => String(item || '').trim()).filter(Boolean)))
}

function callApi(
  apiBaseUrl: string,
  apiKey: string,
  model: string,
  messages: Array<{ role: string; content: string }>,
  maxTokens: number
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
      max_tokens: maxTokens,
      temperature: 0.7,
      stream: false
    })

    const requester = endpoint.protocol === 'https:' ? https.request : http.request
    const req = requester({
      hostname: endpoint.hostname,
      port: endpoint.port || (endpoint.protocol === 'https:' ? 443 : 80),
      path: endpoint.pathname + endpoint.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body).toString(),
        Authorization: `Bearer ${apiKey}`
      }
    }, (res) => {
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
          reject(new Error(`AI 返回格式异常：${data.slice(0, 240)}`))
        } catch {
          reject(new Error(`AI 返回不是合法 JSON：${data.slice(0, 240)}`))
        }
      })
    })

    req.setTimeout(API_TIMEOUT_MS, () => {
      req.destroy()
      reject(new Error('AI 请求超时'))
    })
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

class PersonaRuntimeService {
  private configService: { get: (key: string) => unknown } | null = null

  private getConfigService(): { get: (key: string) => unknown } {
    if (this.configService) return this.configService
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { ConfigService } = require('./config')
    this.configService = ConfigService.getInstance()
    return this.configService
  }

  private getSharedAiConfig(): { apiBaseUrl: string; apiKey: string; model: string; maxTokens: number } {
    const config = this.getConfigService()
    return {
      apiBaseUrl: String(config.get('aiModelApiBaseUrl') || '').trim(),
      apiKey: String(config.get('aiModelApiKey') || '').trim(),
      model: String(config.get('aiModelApiModel') || 'gpt-4o-mini').trim() || 'gpt-4o-mini',
      maxTokens: normalizeApiMaxTokens(config.get('aiModelApiMaxTokens'))
    }
  }

  private resolveExportedSkillRoots(explicitRoots?: string[]): string[] {
    if (explicitRoots && explicitRoots.length > 0) {
      return dedupeRoots(explicitRoots)
    }

    const config = this.getConfigService()
    const configuredSkillPath = String(config.get('personaSkillOutputPath') || '').trim()
    const configuredExportPath = String(config.get('exportPath') || '').trim()

    return dedupeRoots([
      configuredSkillPath,
      configuredExportPath ? path.join(configuredExportPath, 'persona-skills') : '',
      ...resolveDownloadsPersonaRoots()
    ])
  }

  private async buildSkillSummary(folderPath: string, sourceKind: SkillLabSourceKind): Promise<SkillLabSkillSummary | null> {
    const skillPath = path.join(folderPath, 'SKILL.md')
    if (!(await fileExists(skillPath))) return null

    const stat = await fs.stat(folderPath)
    const skillMarkdown = await fs.readFile(skillPath, 'utf8')
    const title = stripMarkdownTitle(skillMarkdown) || path.basename(folderPath)
    const profilePath = path.join(folderPath, 'persona-profile.json')
    const manifestPath = path.join(folderPath, 'skill-manifest.json')

    let description: string | undefined
    if (await fileExists(manifestPath)) {
      try {
        const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'))
        description = String(manifest?.subject?.displayName || manifest?.type || '').trim() || undefined
      } catch {
        description = undefined
      }
    }

    return {
      id: toSafeSkillId(folderPath),
      title,
      folderPath,
      sourceKind,
      hasProfile: await fileExists(profilePath),
      updatedAt: stat.mtimeMs,
      description
    }
  }

  async listExportedSkills(options?: { roots?: string[] }): Promise<SkillLabSkillSummary[]> {
    const roots = this.resolveExportedSkillRoots(options?.roots)
    const collected: SkillLabSkillSummary[] = []

    for (const root of roots) {
      if (!(await fileExists(root))) continue
      const entries = await fs.readdir(root, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.isDirectory()) continue
        const summary = await this.buildSkillSummary(path.join(root, entry.name), 'exported')
        if (summary) collected.push(summary)
      }
    }

    collected.sort((left, right) => right.updatedAt - left.updatedAt)
    return collected
  }

  async loadSkillFromFolder(folderPath: string, sourceKind: SkillLabSourceKind): Promise<SkillLabLoadedSkill> {
    const normalizedFolderPath = String(folderPath || '').trim()
    if (!normalizedFolderPath) {
      throw new Error('缺少 skill 目录路径')
    }

    const summary = await this.buildSkillSummary(normalizedFolderPath, sourceKind)
    if (!summary) {
      throw new Error('所选目录缺少 SKILL.md，不能作为可用 skill')
    }

    const readOptional = async (fileName: string): Promise<string | undefined> => {
      const targetPath = path.join(normalizedFolderPath, fileName)
      if (!(await fileExists(targetPath))) return undefined
      return fs.readFile(targetPath, 'utf8')
    }

    return {
      summary,
      skillMarkdown: await fs.readFile(path.join(normalizedFolderPath, 'SKILL.md'), 'utf8'),
      profileJson: await readOptional('persona-profile.json'),
      profileMarkdown: await readOptional('persona-profile.md'),
      manifestJson: await readOptional('skill-manifest.json'),
      sourceSummaryJson: await readOptional('source-summary.json')
    }
  }

  async chat(payload: {
    folderPath: string
    messages: SkillLabChatMessage[]
    userMessage: string
  }): Promise<SkillLabChatResult> {
    const config = this.getSharedAiConfig()
    if (!config.apiBaseUrl || !config.apiKey) {
      return { success: false, error: '请先在设置中完成通用 AI 模型配置' }
    }

    try {
      const loaded = await this.loadSkillFromFolder(payload.folderPath, 'manual')
      const history = Array.isArray(payload.messages) ? payload.messages : []
      const userMessage = String(payload.userMessage || '').trim()
      if (!userMessage) {
        return { success: false, error: '请输入测试消息' }
      }

      const profileContext = loaded.profileJson
        ? `\n\n## Persona Profile Snapshot\n${loaded.profileJson.slice(0, 6000)}`
        : ''

      const requestMessages: Array<{ role: string; content: string }> = [
        {
          role: 'system',
          content: `${loaded.skillMarkdown.trim()}${profileContext}`
        },
        ...history.flatMap((message) => {
          if (!message?.content?.trim()) return []
          return [{
            role: message.role,
            content: message.content.trim()
          }]
        }),
        {
          role: 'user',
          content: userMessage
        }
      ]

      const replyContent = await callApi(
        config.apiBaseUrl,
        config.apiKey,
        config.model,
        requestMessages,
        clampTokens(Math.max(config.maxTokens, CHAT_OUTPUT_MIN_TOKENS), CHAT_OUTPUT_MIN_TOKENS, CHAT_OUTPUT_MAX_TOKENS)
      )

      return {
        success: true,
        model: config.model,
        reply: {
          role: 'assistant',
          content: replyContent,
          timestamp: Date.now()
        }
      }
    } catch (error) {
      return { success: false, error: (error as Error).message || String(error) }
    }
  }
}

export const personaRuntimeService = new PersonaRuntimeService()
