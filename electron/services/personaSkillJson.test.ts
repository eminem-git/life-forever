import test from 'node:test'
import assert from 'node:assert/strict'
import { parseJsonObjectResponse } from './personaSkillJson'

test('parses fenced json objects', () => {
  const raw = '```json\n{"summary":{"oneLine":"ok"}}\n```'
  const parsed = parseJsonObjectResponse(raw)
  assert.equal((parsed.value as any).summary.oneLine, 'ok')
  assert.equal(parsed.repaired, false)
})

test('repairs trailing commas and literal newlines inside strings', () => {
  const raw = '{\n  "summary": {\n    "oneLine": "第一行\n第二行",\n    "portrait": "test",\n  },\n  "boundaries": ["a",],\n}'
  const parsed = parseJsonObjectResponse(raw)
  assert.equal((parsed.value as any).summary.oneLine, '第一行\n第二行')
  assert.deepEqual((parsed.value as any).boundaries, ['a'])
  assert.equal(parsed.repaired, true)
})

test('extracts json object from surrounding prose', () => {
  const raw = '下面是结果：\n{\n  "summary": {"oneLine": "ok"}\n}\n请查收'
  const parsed = parseJsonObjectResponse(raw)
  assert.equal((parsed.value as any).summary.oneLine, 'ok')
})

test('repairs unescaped quotes inside string values', () => {
  const raw = '{\n  "summary": {\n    "oneLine": "她会说 "嘿嘿" 然后继续聊天",\n    "portrait": "ok"\n  }\n}'
  const parsed = parseJsonObjectResponse(raw)
  assert.equal((parsed.value as any).summary.oneLine, '她会说 "嘿嘿" 然后继续聊天')
  assert.equal(parsed.repaired, true)
})
