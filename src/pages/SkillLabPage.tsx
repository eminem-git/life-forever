import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Bot, FileSearch, FolderOpen, Loader2, RefreshCw, Send, Sparkles, Trash2 } from 'lucide-react'
import * as configService from '../services/config'
import type { SkillLabChatMessage, SkillLabLoadedSkill, SkillLabSkillSummary } from '../types/skillLab'
import './SkillLabPage.scss'

type PreviewTab = 'skill' | 'profile-json' | 'profile-markdown' | 'manifest' | 'source-summary'

const PREVIEW_LABELS: Record<PreviewTab, string> = {
  skill: 'SKILL.md',
  'profile-json': '人物档案 JSON',
  'profile-markdown': '人物档案预览',
  manifest: 'Manifest',
  'source-summary': '来源摘要'
}

interface SkillSourcePanelProps {
  exportedSkills: SkillLabSkillSummary[]
  selectedSkillMeta: SkillLabSkillSummary | null
  isRefreshing: boolean
  loadError: string
  onRefresh: () => void
  onPickLocalSkill: () => void
  onLoadSkill: (summary: SkillLabSkillSummary) => void
}

const SkillSourcePanel = memo(function SkillSourcePanel({
  exportedSkills,
  selectedSkillMeta,
  isRefreshing,
  loadError,
  onRefresh,
  onPickLocalSkill,
  onLoadSkill
}: SkillSourcePanelProps) {
  return (
    <section className="skill-lab-column skill-source-column">
      <div className="skill-lab-panel">
        <div className="skill-lab-panel-header">
          <div>
            <h2>Skill 测试</h2>
            <p>加载 ?? 导出的 skill，或手动选择本地目录。</p>
          </div>
          <button className="icon-btn" onClick={onRefresh} disabled={isRefreshing} title="刷新导出列表">
            {isRefreshing ? <Loader2 size={16} className="spin" /> : <RefreshCw size={16} />}
          </button>
        </div>

        <div className="skill-lab-actions">
          <button className="primary-btn" onClick={onPickLocalSkill}>
            <FolderOpen size={15} />
            选择本地 Skill
          </button>
        </div>

        {loadError && <div className="skill-lab-alert error">{loadError}</div>}

        <div className="skill-source-group">
          <div className="group-title">
            <Sparkles size={14} />
            ?? 导出
          </div>
          <div className="skill-source-list">
            {exportedSkills.length === 0 ? (
              <div className="skill-empty-state">还没有找到可用的导出 skill。</div>
            ) : exportedSkills.map((skill) => {
              const active = selectedSkillMeta?.folderPath === skill.folderPath
              return (
                <button
                  key={skill.id}
                  type="button"
                  className={`skill-source-item ${active ? 'active' : ''}`}
                  onClick={() => onLoadSkill(skill)}
                >
                  <div className="skill-source-item-title">{skill.title}</div>
                  <div className="skill-source-item-meta">
                    <span>{skill.hasProfile ? '带人物档案' : '仅 SKILL.md'}</span>
                    <span>{new Date(skill.updatedAt).toLocaleString()}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
})

interface SkillPreviewPanelProps {
  availableTabs: PreviewTab[]
  previewTab: PreviewTab
  previewContent: string
  selectedSkillMeta: SkillLabSkillSummary | null
  onSelectTab: (tab: PreviewTab) => void
  onOpenFolder: () => void
}

const SkillPreviewPanel = memo(function SkillPreviewPanel({
  availableTabs,
  previewTab,
  previewContent,
  selectedSkillMeta,
  onSelectTab,
  onOpenFolder
}: SkillPreviewPanelProps) {
  const previewNode = useMemo(() => {
    if (!selectedSkillMeta) return null
    if (previewTab === 'skill' || previewTab === 'profile-markdown') {
      return <ReactMarkdown remarkPlugins={[remarkGfm]}>{previewContent}</ReactMarkdown>
    }
    return <pre>{previewContent}</pre>
  }, [previewContent, previewTab, selectedSkillMeta])

  return (
    <section className="skill-lab-column skill-preview-column">
      <div className="skill-lab-panel">
        <div className="skill-lab-panel-header">
          <div>
            <h3>{selectedSkillMeta?.title || '未加载 Skill'}</h3>
            <p>{selectedSkillMeta?.folderPath || '先从左侧选择一个 skill。'}</p>
          </div>
          {selectedSkillMeta && (
            <button className="secondary-btn" onClick={onOpenFolder}>
              <FileSearch size={15} />
              打开目录
            </button>
          )}
        </div>

        {selectedSkillMeta ? (
          <>
            <div className="skill-preview-tabs">
              {availableTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`preview-tab ${previewTab === tab ? 'active' : ''}`}
                  onClick={() => onSelectTab(tab)}
                >
                  {PREVIEW_LABELS[tab]}
                </button>
              ))}
            </div>

            <div className="skill-preview-content">{previewNode}</div>
          </>
        ) : (
          <div className="skill-empty-state">左侧加载一个 skill 后，这里会显示内容预览。</div>
        )}
      </div>
    </section>
  )
})

interface SkillChatPanelProps {
  activeModel: string
  chatMessages: SkillLabChatMessage[]
  chatError: string
  draftMessage: string
  isSending: boolean
  selectedSkill: SkillLabLoadedSkill | null
  onDraftChange: (value: string) => void
  onSend: () => void
  onClear: () => void
}

const SkillChatPanel = memo(function SkillChatPanel({
  activeModel,
  chatMessages,
  chatError,
  draftMessage,
  isSending,
  selectedSkill,
  onDraftChange,
  onSend,
  onClear
}: SkillChatPanelProps) {
  return (
    <section className="skill-lab-column skill-chat-column">
      <div className="skill-lab-panel">
        <div className="skill-lab-panel-header">
          <div>
            <h3>多轮测试</h3>
            <p>{activeModel ? `当前模型：${activeModel}` : '当前模型会在首次加载后显示。'}</p>
          </div>
          <button
            className="secondary-btn danger"
            onClick={onClear}
            disabled={chatMessages.length === 0}
          >
            <Trash2 size={15} />
            清空上下文
          </button>
        </div>

        <div className="skill-chat-thread">
          {chatMessages.length === 0 ? (
            <div className="skill-empty-state">
              这里会保留当前页面内的多轮测试上下文。切换 skill 后会自动清空。
            </div>
          ) : chatMessages.map((message, index) => (
            <div key={`${message.timestamp}-${index}`} className={`skill-chat-bubble ${message.role}`}>
              <div className="bubble-meta">
                {message.role === 'assistant' ? <Bot size={14} /> : <Sparkles size={14} />}
                <span>{message.role === 'assistant' ? 'Skill 回复' : '你'}</span>
              </div>
              <div className="bubble-content">{message.content}</div>
            </div>
          ))}
        </div>

        {chatError && <div className="skill-lab-alert error">{chatError}</div>}

        <div className="skill-chat-composer">
          <textarea
            value={draftMessage}
            onChange={(event) => onDraftChange(event.target.value)}
            placeholder={selectedSkill ? '输入一句话，测试这个 skill 会怎么回复你。' : '先加载一个 skill。'}
            disabled={!selectedSkill || isSending}
          />
          <button className="primary-btn" onClick={onSend} disabled={!selectedSkill || !draftMessage.trim() || isSending}>
            {isSending ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
            {isSending ? '发送中...' : '发送测试'}
          </button>
        </div>
      </div>
    </section>
  )
})

function SkillLabPage() {
  const [exportedSkills, setExportedSkills] = useState<SkillLabSkillSummary[]>([])
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [selectedSkill, setSelectedSkill] = useState<SkillLabLoadedSkill | null>(null)
  const [previewTab, setPreviewTab] = useState<PreviewTab>('skill')
  const [chatMessages, setChatMessages] = useState<SkillLabChatMessage[]>([])
  const [draftMessage, setDraftMessage] = useState('')
  const [chatError, setChatError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [activeModel, setActiveModel] = useState('')

  const loadExportedSkills = useCallback(async () => {
    setIsRefreshing(true)
    setLoadError('')
    try {
      const [skills, model] = await Promise.all([
        window.electronAPI.skillLab.listExportedSkills(),
        configService.getAiModelApiModel()
      ])
      setExportedSkills(skills)
      setActiveModel(model || '')
      setSelectedSkill((current) => current || null)
    } catch (error) {
      setLoadError((error as Error).message || '加载导出 skills 失败')
    } finally {
      setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    void loadExportedSkills()
  }, [loadExportedSkills])

  useEffect(() => {
    if (selectedSkill || exportedSkills.length === 0) return

    void (async () => {
      try {
        const first = await window.electronAPI.skillLab.loadSkill({
          folderPath: exportedSkills[0].folderPath,
          sourceKind: 'exported'
        })
        setSelectedSkill(first)
      } catch (error) {
        setLoadError((error as Error).message || '加载默认 skill 失败')
      }
    })()
  }, [exportedSkills, selectedSkill])

  const availableTabs = useMemo(() => {
    const loaded = selectedSkill
    if (!loaded) return ['skill'] as PreviewTab[]
    const tabs: PreviewTab[] = ['skill']
    if (loaded.profileJson) tabs.push('profile-json')
    if (loaded.profileMarkdown) tabs.push('profile-markdown')
    if (loaded.manifestJson) tabs.push('manifest')
    if (loaded.sourceSummaryJson) tabs.push('source-summary')
    return tabs
  }, [selectedSkill])

  useEffect(() => {
    if (!availableTabs.includes(previewTab)) {
      setPreviewTab(availableTabs[0] || 'skill')
    }
  }, [availableTabs, previewTab])

  const loadSkill = useCallback(async (summary: SkillLabSkillSummary) => {
    setChatError('')
    setLoadError('')
    try {
      const loaded = await window.electronAPI.skillLab.loadSkill({
        folderPath: summary.folderPath,
        sourceKind: summary.sourceKind
      })
      setSelectedSkill(loaded)
      setChatMessages([])
      setDraftMessage('')
      setPreviewTab('skill')
    } catch (error) {
      setLoadError((error as Error).message || '加载 skill 失败')
    }
  }, [])

  const handleRefresh = useCallback(() => {
    void loadExportedSkills()
  }, [loadExportedSkills])

  const handlePickLocalSkill = useCallback(async () => {
    const result = await window.electronAPI.dialog.openFile({
      title: '选择本地 Skill 目录',
      properties: ['openDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return

    setChatError('')
    setLoadError('')
    try {
      const loaded = await window.electronAPI.skillLab.loadSkill({
        folderPath: result.filePaths[0],
        sourceKind: 'manual'
      })
      setSelectedSkill(loaded)
      setChatMessages([])
      setDraftMessage('')
      setPreviewTab('skill')
    } catch (error) {
      setLoadError((error as Error).message || '所选目录不是有效 skill')
    }
  }, [])

  const handleSend = useCallback(async () => {
    const userMessage = draftMessage.trim()
    if (!selectedSkill || !userMessage || isSending) return
    setIsSending(true)
    setChatError('')
    const nextUserMessage: SkillLabChatMessage = {
      role: 'user',
      content: userMessage,
      timestamp: Date.now()
    }
    const nextHistory = [...chatMessages, nextUserMessage]
    setChatMessages(nextHistory)
    setDraftMessage('')

    try {
      const result = await window.electronAPI.skillLab.chat({
        folderPath: selectedSkill.summary.folderPath,
        messages: chatMessages,
        userMessage
      })
      if (!result.success || !result.reply) {
        setChatError(result.error || '模型没有返回结果')
        setChatMessages(chatMessages)
        setDraftMessage(userMessage)
        return
      }
      if (result.model) {
        setActiveModel(result.model)
      }
      setChatMessages([...nextHistory, result.reply])
    } catch (error) {
      setChatError((error as Error).message || '发送失败')
      setChatMessages(chatMessages)
      setDraftMessage(userMessage)
    } finally {
      setIsSending(false)
    }
  }, [chatMessages, draftMessage, isSending, selectedSkill])

  const handleClearChat = useCallback(() => {
    setChatMessages([])
    setChatError('')
  }, [])

  const handleOpenFolder = useCallback(() => {
    if (!selectedSkill) return
    void window.electronAPI.shell.openPath(selectedSkill.summary.folderPath)
  }, [selectedSkill])

  const previewContent = useMemo(() => {
    if (!selectedSkill) return ''
    switch (previewTab) {
      case 'skill':
        return selectedSkill.skillMarkdown
      case 'profile-json':
        return selectedSkill.profileJson || ''
      case 'profile-markdown':
        return selectedSkill.profileMarkdown || ''
      case 'manifest':
        return selectedSkill.manifestJson || ''
      case 'source-summary':
        return selectedSkill.sourceSummaryJson || ''
      default:
        return ''
    }
  }, [previewTab, selectedSkill])

  const selectedSkillMeta = selectedSkill?.summary || null

  return (
    <div className="skill-lab-page">
      <SkillSourcePanel
        exportedSkills={exportedSkills}
        selectedSkillMeta={selectedSkillMeta}
        isRefreshing={isRefreshing}
        loadError={loadError}
        onRefresh={handleRefresh}
        onPickLocalSkill={() => { void handlePickLocalSkill() }}
        onLoadSkill={(summary) => { void loadSkill(summary) }}
      />

      <SkillPreviewPanel
        availableTabs={availableTabs}
        previewTab={previewTab}
        previewContent={previewContent}
        selectedSkillMeta={selectedSkillMeta}
        onSelectTab={setPreviewTab}
        onOpenFolder={handleOpenFolder}
      />

      <SkillChatPanel
        activeModel={activeModel}
        chatMessages={chatMessages}
        chatError={chatError}
        draftMessage={draftMessage}
        isSending={isSending}
        selectedSkill={selectedSkill}
        onDraftChange={setDraftMessage}
        onSend={() => { void handleSend() }}
        onClear={handleClearChat}
      />
    </div>
  )
}

export default SkillLabPage
