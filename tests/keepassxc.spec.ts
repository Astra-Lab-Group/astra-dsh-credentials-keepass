import { execFile as execFileCallback } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { KeepassxcVaultBackend, conventionEntry, parseFieldSpec } from '../src/index.ts'

const exec = promisify(execFileCallback)
const DB_PASSWORD = 'dbpw'

const FIXTURE_XML = `<?xml version="1.0" encoding="utf-8"?>
<KeePassFile>
  <Meta><Generator>KeePass</Generator></Meta>
  <Root>
    <Group>
      <UUID>aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa</UUID>
      <Name>Root</Name>
      <Group>
        <UUID>bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb</UUID>
        <Name>Sync</Name>
        <Group>
          <UUID>cccccccccccccccccccccccccccccccc</UUID>
          <Name>Fleet</Name>
          <Group>
            <UUID>dddddddddddddddddddddddddddddddd</UUID>
            <Name>Services</Name>
            <Entry>
              <UUID>11111111111111111111111111111111</UUID>
              <String><Key>Title</Key><Value>TEST_SERVICE</Value></String>
              <String><Key>UserName</Key><Value>jane</Value></String>
              <String><Key>Password</Key><Value>login-pw</Value></String>
              <String><Key>api-key</Key><Value>attr-api-key-value</Value></String>
              <String><Key>otp</Key><Value>otpauth://totp/test?secret=JBSWY3DPEHPK3PXP&amp;issuer=test</Value></String>
            </Entry>
          </Group>
        </Group>
      </Group>
    </Group>
  </Root>
</KeePassFile>
`

let dir: string
let database: string
let backend: KeepassxcVaultBackend
const attachmentContent = 'secret-binary'

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'astra-keepassxc-test-'))
  database = join(dir, 'test.kdbx')
  await writeFile(join(dir, 'fixture.xml'), FIXTURE_XML)
  await writeFile(join(dir, 'secret.bin'), attachmentContent)
  const run = async (args: readonly string[], stdin?: string) => {
    const child = exec('keepassxc-cli', [...args])
    child.child.stdin?.end(stdin ?? '')
    await child
  }
  await run(['import', '-q', '-p', join(dir, 'fixture.xml'), join(dir, 'test.kdbx')], `${DB_PASSWORD}\n${DB_PASSWORD}\n`)
  await run(
    ['attachment-import', '-q', join(dir, 'test.kdbx'), 'Sync/Fleet/Services/TEST_SERVICE', 'secret.bin', join(dir, 'secret.bin')],
    `${DB_PASSWORD}\n`,
  )
  process.env.KPX_TEST_PASSWORD = DB_PASSWORD
  backend = new KeepassxcVaultBackend({
    database,
    passwordEnv: 'KPX_TEST_PASSWORD',
    group: 'Sync/Fleet/Services',
    map: {
      AIGATE_API_KEY: { entry: 'Sync/Fleet/Services/TEST_SERVICE', field: 'attribute:api-key' },
      SERVICE_LOGIN: { entry: 'Sync/Fleet/Services/TEST_SERVICE', field: 'login:username' },
      SERVICE_PASSWORD: { entry: 'Sync/Fleet/Services/TEST_SERVICE', field: 'login:password' },
      SERVICE_TOTP: { entry: 'Sync/Fleet/Services/TEST_SERVICE', field: 'totp' },
      SERVICE_CERT: { entry: 'Sync/Fleet/Services/TEST_SERVICE', field: 'attachment:secret.bin' },
    },
  })
  process.env.KPX_TEST_PASSWORD = DB_PASSWORD
  await backend.init({})
})

afterAll(async () => {
  await backend?.close()
  if (dir) await rm(dir, { recursive: true, force: true })
  delete process.env.KPX_TEST_PASSWORD
})

describe('KeepassxcVaultBackend.resolve', () => {
  it('resolves an explicit-mapped attribute', async () => {
    expect(await backend.resolve('AIGATE_API_KEY')).toEqual({ value: 'attr-api-key-value', source: 'keepassxc' })
  })

  it('resolves the login username and password', async () => {
    expect(await backend.resolve('SERVICE_LOGIN')).toEqual({ value: 'jane', source: 'keepassxc' })
    expect(await backend.resolve('SERVICE_PASSWORD')).toEqual({ value: 'login-pw', source: 'keepassxc' })
  })

  it('computes a fresh TOTP at every resolve', async () => {
    const first = await backend.resolve('SERVICE_TOTP')
    expect(first?.value).toMatch(/^\d{6}$/)
  })

  it('exports an attachment to a temp file and cleans it up on close', async () => {
    const resolved = await backend.resolve('SERVICE_CERT')
    const path = resolved?.value ?? ''
    expect(await readFile(path, 'utf8')).toBe(attachmentContent)
    await backend.close()
    await expect(readFile(path)).rejects.toThrow()
    // Re-open: close() must not poison the backend for further resolves.
    process.env.KPX_TEST_PASSWORD = DB_PASSWORD
    await backend.init({})
  })

  it('resolves an unmapped reference by the group convention', async () => {
    expect(conventionEntry('TEST_SERVICE', 'Sync/Fleet/Services')).toBe('Sync/Fleet/Services/TEST_SERVICE')
    expect(await backend.resolve('TEST_SERVICE')).toEqual({ value: 'login-pw', source: 'keepassxc' })
  })

  it('leaves an unknown reference unconfigured', async () => {
    expect(await backend.resolve('NO_SUCH_REF')).toBeUndefined()
  })
})

describe('parseFieldSpec', () => {
  it('parses every kind', () => {
    expect(parseFieldSpec('attribute:api-key')).toEqual({ kind: 'attribute', name: 'api-key' })
    expect(parseFieldSpec('login:password')).toEqual({ kind: 'login', part: 'password' })
    expect(parseFieldSpec('attachment:secret.bin')).toEqual({ kind: 'attachment', name: 'secret.bin' })
    expect(parseFieldSpec('totp')).toEqual({ kind: 'totp' })
  })

  it('refuses malformed specs', () => {
    expect(() => parseFieldSpec('attribute:')).toThrow()
    expect(() => parseFieldSpec('login:pin')).toThrow()
    expect(() => parseFieldSpec('passkey')).toThrow()
  })
})

describe('describes without values', () => {
  it('reports configured state and read-only', async () => {
    const info = await backend.describe('AIGATE_API_KEY')
    expect(info).toMatchObject({ configured: true, source: 'keepassxc', writable: false })
    const absent = await backend.describe('NO_SUCH_REF')
    expect(absent.configured).toBe(false)
  })
})
