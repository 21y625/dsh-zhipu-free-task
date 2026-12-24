import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { apply, buildMessages, normalizeConfig } from '../index.js'

const SETUP_PATH = '/zhipu-free/setup'
const AUTO_PATH = '/zhipu-free/auto'
const TEST_PROFILE_DIR = mkdtempSync(join(tmpdir(), 'dsh-zhipu-free-task-test-'))
process.env.DSH_PROFILE_DIR = TEST_PROFILE_DIR
process.on('exit', () => {
  try {
    rmSync(TEST_PROFILE_DIR, { recursive: true, force: true })
  } catch {
    // Best-effort cleanup of the test-owned temporary directory.
  }
})

function makeHarness() {
  const tools = new Map()
  const routes = new Map()
  const values = new Map()
  const prompts = new Map()
  const credentials = {
    async resolve(ref) {
      return values.has(ref) ? { value: values.get(ref), source: 'stored' } : undefined
    },
    async describe(ref) {
      return values.has(ref)
        ? { configured: true, source: 'stored', writable: true }
        : { configured: false, writable: true }
    },
    async set(ref, value) {
      values.set(ref, value)
    },
    async unset(ref) {
      values.delete(ref)
    },
  }
  const webServer = {
    getOrigin: () => 'http://127.0.0.1:7268',
    register(route) {
      routes.set(route.path, route)
      return () => routes.delete(route.path)
    },
  }
  const scope = {
    webServer,
    effect(fn) {
      return fn()
    },
  }
  const ctx = {
    credentials,
    tools: {
      register(tool) {
        tools.set(tool.name, tool)
        return () => tools.delete(tool.name)
      },
    },
    effect(fn) {
      return fn()
    },
    inject(deps, callback) {
      assert.ok(deps.includes('webServer'))
      return callback(scope)
    },
    systemPrompt: {
      section(section) {
        prompts.set(section.name, section)
        return () => prompts.delete(section.name)
      },
    },
    get(name) {
      if (name === 'webApp') return { getAdvertisedUrl: () => 'http://127.0.0.1:7268' }
      if (name === 'webServer') return webServer
      return undefined
    },
  }
  return { ctx, tools, routes, values, prompts }
}

function makeResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return typeof body === 'string' ? body : JSON.stringify(body)
    },
  }
}

function makeRequest(method, body, extraHeaders = {}) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)])
  req.method = method
  req.url = SETUP_PATH
  req.headers = {
    host: '127.0.0.1:7268',
    origin: 'http://127.0.0.1:7268',
    'sec-fetch-site': 'same-origin',
    ...extraHeaders,
  }
  return req
}

function makeResponseRecorder() {
  return {
    statusCode: null,
    headers: {},
    body: '',
    writeHead(status, headers = {}) {
      this.statusCode = status
      this.headers = { ...this.headers, ...headers }
      return this
    },
    end(chunk) {
      if (chunk !== undefined) this.body += String(chunk)
    },
  }
}

async function invoke(route, method, body, headers, url = SETUP_PATH) {
  const req = makeRequest(method, body, headers)
  req.url = url
  const res = makeResponseRecorder()
  await route.handler(req, res)
  return res
}

const draftResponse = {
  id: 'chat-test',
  model: 'glm-4.7-flash',
  choices: [
    {
      index: 0,
      message: { role: 'assistant', content: '  这是草稿。  ' },
      finish_reason: 'stop',
    },
  ],
  usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 },
}

test('registers the tool and sends a self-contained chat completion request', async () => {
  const harness = makeHarness()
  harness.values.set('ZHIPU_API_KEY', 'test-key')
  apply(harness.ctx, {})
  const tool = harness.tools.get('zhipu_free_task')
  assert.ok(tool)

  const originalFetch = globalThis.fetch
  let captured
  globalThis.fetch = async (url, init) => {
    captured = { url, init, json: JSON.parse(init.body) }
    return makeResponse(200, draftResponse)
  }
  try {
    const value = await tool.execute(
      { task: '写一句问候', input: '收件人是小明。' },
      { signal: new AbortController().signal },
    )
    assert.equal(value.text, '这是草稿。')
    assert.equal(value.model, 'glm-4.7-flash')
    assert.equal(value.finishReason, 'stop')
    assert.deepEqual(value.usage, { promptTokens: 12, completionTokens: 8, totalTokens: 20 })

    assert.equal(captured.url, 'https://open.bigmodel.cn/api/paas/v4/chat/completions')
    assert.equal(captured.init.method, 'POST')
    assert.equal(captured.init.headers.authorization, 'Bearer test-key')
    assert.equal(captured.json.model, 'glm-4.7-flash')
    assert.equal(captured.json.stream, false)
    assert.equal(captured.json.max_tokens, 2048)
    assert.equal(captured.json.temperature, 0.6)
    assert.deepEqual(captured.json.thinking, { type: 'disabled' })
    assert.match(captured.json.messages[1].content, /写一句问候/)
    assert.match(captured.json.messages[1].content, /收件人是小明/)
    assert.ok(!JSON.stringify(captured.json).includes('test-key'))

    const rendered = tool.output.render({}, value)[0].text
    assert.match(rendered, /这是草稿/)
    assert.match(rendered, /input 12 \/ output 8 tokens/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('missing API key fails with the setup-page URL and does not make a request', async () => {
  const harness = makeHarness()
  apply(harness.ctx, {})
  const tool = harness.tools.get('zhipu_free_task')
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new Error('fetch must not be called without a key')
  }
  try {
    await assert.rejects(
      tool.execute({ task: '写一句问候' }, { signal: new AbortController().signal }),
      (error) => {
        assert.match(error.message, /ZHIPU_API_KEY/)
        assert.match(error.message, /http:\/\/127\.0\.0\.1:7268\/zhipu-free\/setup/)
        return true
      },
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('falls back to the next free model when the primary is overloaded', async () => {
  const harness = makeHarness()
  harness.values.set('ZHIPU_API_KEY', 'test-key')
  apply(harness.ctx, {})
  const tool = harness.tools.get('zhipu_free_task')
  const originalFetch = globalThis.fetch
  const requestedModels = []
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body)
    requestedModels.push(body.model)
    if (body.model === 'glm-4.7-flash') {
      return makeResponse(429, { error: { code: '1305', message: '该模型当前访问量过大，请您稍后再试' } })
    }
    return makeResponse(200, {
      model: 'glm-4-flash',
      choices: [{ message: { content: '回退成功' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 6, completion_tokens: 4, total_tokens: 10 },
    })
  }
  try {
    const value = await tool.execute(
      { task: '写一句问候' },
      { signal: new AbortController().signal },
    )
    assert.deepEqual(requestedModels, ['glm-4.7-flash', 'glm-4-flash'])
    assert.equal(value.text, '回退成功')
    assert.equal(value.model, 'glm-4-flash')
    assert.match(tool.output.render({}, value)[0].text, /Zhipu glm-4-flash/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('reports every candidate when all free models are overloaded', async () => {
  const harness = makeHarness()
  harness.values.set('ZHIPU_API_KEY', 'test-key')
  apply(harness.ctx, {})
  const tool = harness.tools.get('zhipu_free_task')
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    return makeResponse(429, { error: { code: '1305', message: '该模型当前访问量过大，请您稍后再试' } })
  }
  try {
    await assert.rejects(
      tool.execute({ task: '写一句问候' }, { signal: new AbortController().signal }),
      (error) => {
        assert.equal(calls, 2)
        assert.match(error.message, /glm-4\.7-flash/)
        assert.match(error.message, /glm-4-flash/)
        assert.match(error.message, /HTTP 429/)
        return true
      },
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('HTTP errors are clear and do not leak the API key', async () => {
  const harness = makeHarness()
  harness.values.set('ZHIPU_API_KEY', 'very-secret-key-value')
  apply(harness.ctx, {})
  const tool = harness.tools.get('zhipu_free_task')
  const originalFetch = globalThis.fetch
  try {
    globalThis.fetch = async () =>
      makeResponse(401, { error: { code: '1000', message: 'invalid api key' } })
    await assert.rejects(
      tool.execute({ task: '写一句问候' }, { signal: new AbortController().signal }),
      (error) => {
        assert.match(error.message, /HTTP 401/)
        assert.match(error.message, /BigModel API Key/)
        assert.ok(!error.message.includes('very-secret-key-value'))
        return true
      },
    )

    globalThis.fetch = async () =>
      makeResponse(429, { error: { code: '1305', message: 'rate limit reached' } })
    await assert.rejects(
      tool.execute({ task: '写一句问候' }, { signal: new AbortController().signal }),
      /HTTP 429/,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a truncated answer is labelled and still returned', async () => {
  const harness = makeHarness()
  harness.values.set('ZHIPU_API_KEY', 'test-key')
  apply(harness.ctx, {})
  const tool = harness.tools.get('zhipu_free_task')
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () =>
    makeResponse(200, {
      model: 'glm-4.7-flash',
      choices: [{ message: { content: '没有写完的回答' }, finish_reason: 'length' }],
      usage: { prompt_tokens: 5, completion_tokens: 2048, total_tokens: 2053 },
    })
  try {
    const value = await tool.execute(
      { task: '写一段长文' },
      { signal: new AbortController().signal },
    )
    assert.equal(value.finishReason, 'length')
    assert.match(tool.output.render({}, value)[0].text, /Truncated/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('setup route saves, reports, protects, and clears the key', async () => {
  const harness = makeHarness()
  apply(harness.ctx, {})
  const route = harness.routes.get(SETUP_PATH)
  assert.ok(route)
  assert.equal(route.auth, 'anonymous')

  let res = await invoke(route, 'GET')
  assert.equal(res.statusCode, 200)
  assert.match(res.headers['content-type'], /text\/html/)
  assert.match(res.body, /智谱免费任务/)
  assert.match(res.body, /尚未配置 API Key/)

  const jsonHeaders = { 'content-type': 'application/json' }
  const savedKey = 'setup-test-key-not-real'
  res = await invoke(route, 'POST', JSON.stringify({ apiKey: savedKey }), jsonHeaders)
  assert.equal(res.statusCode, 200)
  assert.equal(harness.values.get('ZHIPU_API_KEY'), savedKey)
  const parsed = JSON.parse(res.body)
  assert.equal(parsed.ok, true)
  assert.equal(parsed.configured, true)
  assert.ok(!res.body.includes(savedKey))

  res = await invoke(route, 'GET')
  assert.match(res.body, /已配置 API Key/)

  res = await invoke(route, 'POST', JSON.stringify({ apiKey: 'attacker-key' }), {
    ...jsonHeaders,
    origin: 'http://evil.example',
  })
  assert.equal(res.statusCode, 403)
  assert.equal(harness.values.get('ZHIPU_API_KEY'), savedKey)

  res = await invoke(route, 'POST', JSON.stringify({ apiKey: 'wrong-type' }), {
    'content-type': 'text/plain',
  })
  assert.equal(res.statusCode, 415)
  assert.equal(harness.values.get('ZHIPU_API_KEY'), savedKey)

  res = await invoke(route, 'POST', JSON.stringify({ clear: true }), jsonHeaders)
  assert.equal(res.statusCode, 200)
  assert.equal(harness.values.has('ZHIPU_API_KEY'), false)
  assert.equal(JSON.parse(res.body).configured, false)
})

test('automatic delegation switch is per-session, persisted, and drives the prompt section', async () => {
  const harness = makeHarness()
  apply(harness.ctx, {})

  const route = harness.routes.get(AUTO_PATH)
  assert.ok(route)
  assert.equal(route.auth, 'anonymous')
  const section = harness.prompts.get('zhipu-free-task:auto')
  assert.ok(section)
  assert.equal(section.text({ session: { id: 'session-auto-test' } }), '')
  assert.equal(section.text({}), '')

  const jsonHeaders = { 'content-type': 'application/json' }
  const getUrl = `${AUTO_PATH}?sessionId=session-auto-test`
  let res = await invoke(route, 'GET', undefined, undefined, getUrl)
  assert.equal(res.statusCode, 200)
  assert.equal(JSON.parse(res.body).enabled, false)
  assert.equal(JSON.parse(res.body).configured, false)
  harness.values.set('ZHIPU_API_KEY', 'test-key')
  res = await invoke(route, 'GET', undefined, undefined, getUrl)
  assert.equal(JSON.parse(res.body).configured, true)

  res = await invoke(
    route,
    'POST',
    JSON.stringify({ sessionId: 'session-auto-test', enabled: true }),
    jsonHeaders,
  )
  assert.equal(res.statusCode, 200)
  assert.equal(JSON.parse(res.body).enabled, true)
  assert.match(
    section.text({ session: { id: 'session-auto-test' } }),
    /Auto-delegation mode is ON for this session/,
  )
  assert.equal(section.text({ session: { id: 'session-other' } }), '')

  res = await invoke(route, 'POST', JSON.stringify({ sessionId: 'session-auto-test', enabled: 'yes' }), jsonHeaders)
  assert.equal(res.statusCode, 400)
  res = await invoke(route, 'GET', undefined, undefined, `${AUTO_PATH}?sessionId=`)
  assert.equal(res.statusCode, 400)

  res = await invoke(route, 'POST', JSON.stringify({ sessionId: 'session-auto-test', enabled: false }), {
    ...jsonHeaders,
    origin: 'http://evil.example',
  })
  assert.equal(res.statusCode, 403)

  const secondHarness = makeHarness()
  apply(secondHarness.ctx, {})
  let secondSection = secondHarness.prompts.get('zhipu-free-task:auto')
  const secondRoute = secondHarness.routes.get(AUTO_PATH)
  res = await invoke(secondRoute, 'GET', undefined, undefined, getUrl)
  assert.equal(JSON.parse(res.body).enabled, true)
  assert.match(
    secondSection.text({ session: { id: 'session-auto-test' } }),
    /Auto-delegation mode is ON for this session/,
  )

  res = await invoke(
    secondRoute,
    'POST',
    JSON.stringify({ sessionId: 'session-auto-test', enabled: false }),
    jsonHeaders,
  )
  assert.equal(res.statusCode, 200)
  assert.equal(JSON.parse(res.body).enabled, false)
  secondSection = secondHarness.prompts.get('zhipu-free-task:auto')
  assert.equal(secondSection.text({ session: { id: 'session-auto-test' } }), '')

  res = await invoke(secondRoute, 'POST', JSON.stringify({ sessionId: '*', enabled: true }), jsonHeaders)
  assert.equal(res.statusCode, 200)
  assert.equal(JSON.parse(res.body).enabled, true)
  secondSection = secondHarness.prompts.get('zhipu-free-task:auto')
  assert.match(secondSection.text({ session: { id: 'any-other-session' } }), /Auto-delegation mode is ON/)
  res = await invoke(secondRoute, 'POST', JSON.stringify({ sessionId: '*', enabled: false }), jsonHeaders)
  assert.equal(res.statusCode, 200)
  assert.equal(secondSection.text({ session: { id: 'any-other-session' } }), '')
})

test('configuration values are bounded and invalid references fall back safely', () => {
  assert.deepEqual(normalizeConfig({}), {
    model: 'glm-4.7-flash',
    fallbackModels: ['glm-4-flash'],
    endpoint: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    apiKeyEnv: 'ZHIPU_API_KEY',
    maxOutputTokens: 2048,
    temperature: 0.6,
    enableThinking: false,
    timeoutMs: 120000,
    maxInputChars: 120000,
  })
  const normalized = normalizeConfig({
    maxOutputTokens: 999999,
    temperature: 9,
    timeoutMs: 1,
    apiKeyEnv: 'not a shell identifier',
    enableThinking: true,
  })
  assert.equal(normalized.maxOutputTokens, 32768)
  assert.equal(normalized.temperature, 1)
  assert.equal(normalized.timeoutMs, 1000)
  assert.equal(normalized.apiKeyEnv, 'ZHIPU_API_KEY')
  assert.equal(normalized.enableThinking, true)
})

test('task plus input over the configured character limit fails before any request', async () => {
  const harness = makeHarness()
  harness.values.set('ZHIPU_API_KEY', 'test-key')
  apply(harness.ctx, { maxInputChars: 1000 })
  const tool = harness.tools.get('zhipu_free_task')
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new Error('fetch must not be called for an oversized input')
  }
  try {
    await assert.rejects(
      tool.execute(
        { task: '整理材料', input: 'x'.repeat(1000) },
        { signal: new AbortController().signal },
      ),
      /configured limit is 1000/,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('inputFile is read by the plugin and outside-workspace paths are refused', async () => {
  const harness = makeHarness()
  harness.values.set('ZHIPU_API_KEY', 'test-key')
  apply(harness.ctx, {})
  const tool = harness.tools.get('zhipu_free_task')
  const originalFetch = globalThis.fetch
  let captured
  globalThis.fetch = async (_url, init) => {
    captured = JSON.parse(init.body)
    return makeResponse(200, draftResponse)
  }
  try {
    const localeFile = fileURLToPath(new URL('../locale/en.json', import.meta.url))
    await tool.execute(
      { task: '翻译这段 JSON', inputFile: localeFile },
      { signal: new AbortController().signal },
    )
    assert.match(captured.messages[1].content, /Zhipu free tasks/)
    assert.match(captured.messages[1].content, /"meta"/)
    await assert.rejects(
      tool.execute(
        { task: '翻译这段 JSON', inputFile: '../package.json' },
        { signal: new AbortController().signal },
      ),
      /inside the current workspace/,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('messages keep the task and optional material in one standalone prompt', () => {
  const [system, user] = buildMessages('翻译成英文', '原文：你好')
  assert.equal(system.role, 'system')
  assert.equal(user.role, 'user')
  assert.match(user.content, /翻译成英文/)
  assert.match(user.content, /原文：你好/)
  assert.equal(buildMessages('只写一句话')[1].content, '只写一句话')
})
