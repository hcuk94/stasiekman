const GitService = require('../../../lib/GitService')
const Staticman = require('../../../lib/Staticman')

function readConfig (source) {
  const service = new GitService('example-owner', 'example-site', 'main')
  service._pullFile = jest.fn().mockResolvedValue({ content: Buffer.from(source).toString('base64') })
  return service.readFile('staticman.yml')
}

describe('existing YAML repository configuration compatibility', () => {
  test('accepts shared YAML configuration via anchors and merge keys', async () => {
    const config = await readConfig([
      'defaults: &defaults',
      '  moderation: true',
      '  requiredFields: [name, email]',
      'comments:',
      '  <<: *defaults',
      '  branch: main',
      '  moderation: false',
      ''
    ].join('\n'))

    expect(config.comments).toEqual({
      branch: 'main',
      moderation: false,
      requiredFields: ['name', 'email']
    })
  })

  test('retains existing scalar and implicit timestamp types', async () => {
    const config = await readConfig([
      'generatedFields:',
      '  date: 2026-12-22',
      '  yesWord: yes',
      '  onWord: on',
      '  number: 010',
      '  octal: 0o10',
      '  underscored: 1_000',
      '  enabled: TRUE',
      ''
    ].join('\n'))

    expect(config.generatedFields).toEqual({
      date: new Date('2026-12-22T00:00:00.000Z'),
      yesWord: 'yes',
      onWord: 'on',
      number: 10,
      octal: 8,
      underscored: '1_000',
      enabled: true
    })
  })

  test('accepts an existing multiline flow collection layout', async () => {
    const config = await readConfig([
      'requiredFields: [name,',
      ' email',
      ']',
      ''
    ].join('\n'))

    expect(config.requiredFields).toEqual(['name', 'email'])
  })

  test('retains explicit tagged binary and set values', async () => {
    const config = await readConfig([
      'generatedFields:',
      '  bytes: !!binary SGVsbG8=',
      '  names: !!set',
      '    name: null',
      ''
    ].join('\n'))

    expect(Array.from(config.generatedFields.bytes)).toEqual([72, 101, 108, 108, 111])
    expect(config.generatedFields.names).toEqual({ name: null })
  })
})

describe('generated slug compatibility', () => {
  test.each([
    ['Hello World!', 'hello-world'],
    ['FOO_BAR & baz', 'foo_bar-and-baz'],
    ['Some Title ♥', 'some-title-love'],
    ['Café café', 'cafe-cafe'],
    ['straße', 'strasse'],
    ['東京 日本語', ''],
    ['   ', '']
  ])('keeps the established generated path slug for %s', (title, expected) => {
    const context = {
      siteConfig: {
        get: jest.fn().mockReturnValue({
          slug: { type: 'slugify', options: { field: 'title' } }
        })
      }
    }

    const result = Staticman.prototype._applyGeneratedFields.call(context, { title })

    expect(result.slug).toBe(expected)
  })
})
