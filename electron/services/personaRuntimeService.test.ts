import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { personaRuntimeService } from './personaRuntimeService'

async function createTempDir(prefix: string): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), prefix))
}

test('loads a valid skill folder with optional profile files', async () => {
  const root = await createTempDir('weflow-skill-lab-')
  const skillDir = path.join(root, 'demo-skill')
  await fs.mkdir(skillDir, { recursive: true })
  await fs.writeFile(path.join(skillDir, 'SKILL.md'), '# Demo Skill\n\ncontent', 'utf8')
  await fs.writeFile(path.join(skillDir, 'persona-profile.json'), '{"name":"demo"}', 'utf8')

  const loaded = await personaRuntimeService.loadSkillFromFolder(skillDir, 'manual')

  assert.equal(loaded.summary.title, 'Demo Skill')
  assert.equal(loaded.summary.sourceKind, 'manual')
  assert.equal(loaded.summary.hasProfile, true)
  assert.match(loaded.skillMarkdown, /Demo Skill/)
  assert.equal(loaded.profileJson, '{"name":"demo"}')
})

test('rejects folders without SKILL.md', async () => {
  const root = await createTempDir('weflow-skill-lab-invalid-')
  const invalidDir = path.join(root, 'invalid-skill')
  await fs.mkdir(invalidDir, { recursive: true })

  await assert.rejects(
    () => personaRuntimeService.loadSkillFromFolder(invalidDir, 'manual'),
    /SKILL\.md/
  )
})

test('lists exported skill folders from explicit roots', async () => {
  const root = await createTempDir('weflow-exported-skills-')
  const first = path.join(root, 'persona-a')
  const second = path.join(root, 'persona-b')
  await fs.mkdir(first, { recursive: true })
  await fs.mkdir(second, { recursive: true })
  await fs.writeFile(path.join(first, 'SKILL.md'), '# A', 'utf8')
  await fs.writeFile(path.join(second, 'SKILL.md'), '# B', 'utf8')
  await fs.writeFile(path.join(second, 'persona-profile.json'), '{"ok":true}', 'utf8')

  const results = await personaRuntimeService.listExportedSkills({ roots: [root] })

  assert.equal(results.length, 2)
  assert.deepEqual(
    results.map((item) => item.title).sort(),
    ['A', 'B']
  )
  assert.equal(results.find((item) => item.title === 'B')?.hasProfile, true)
})
