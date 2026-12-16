import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  isSafeHttpUrl,
  sanitizeHttpUrl,
  sanitizeIconUrl,
  getSiteEmoji,
  filterCategories,
  countTotalSites,
  isEditableTarget
} from '../src/utils/navigation.js'
import { mockData } from '../src/mock/mock_data.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT = path.resolve(__dirname, '..')

function walkFiles(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkFiles(full, exts, out)
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full)
    }
  }
  return out
}

test('isSafeHttpUrl and sanitizeHttpUrl accept only http/https protocols', () => {
  assert.equal(isSafeHttpUrl('https://example.com'), true)
  assert.equal(isSafeHttpUrl('http://100.64.0.1:18000'), true)
  assert.equal(sanitizeHttpUrl('  https://blog.yunpiao.site/  '), 'https://blog.yunpiao.site/')

  const dangerous = [
    '',
    '   ',
    null,
    undefined,
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    '  javascript:void(0)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'ftp://example.com/file',
    '//evil.example/path',
    'https://example.com/\nfoo'
  ]
  for (const url of dangerous) {
    assert.equal(isSafeHttpUrl(url), false, `expected unsafe URL to fail: ${String(url)}`)
    assert.equal(sanitizeHttpUrl(url), '', `expected unsafe URL to sanitize to empty: ${String(url)}`)
  }
})

test('sanitizeIconUrl allows safe http(s), blob, and clean local paths while rejecting unsafe values', () => {
  assert.equal(sanitizeIconUrl('https://example.com/favicon.ico'), 'https://example.com/favicon.ico')
  assert.equal(sanitizeIconUrl('/sitelogo/github.com.ico'), '/sitelogo/github.com.ico')
  assert.equal(sanitizeIconUrl('./favicon.ico'), './favicon.ico')
  assert.equal(sanitizeIconUrl('blob:https://example.com/uuid'), 'blob:https://example.com/uuid')

  assert.equal(sanitizeIconUrl(''), '')
  assert.equal(sanitizeIconUrl('javascript:alert(1)'), '')
  assert.equal(sanitizeIconUrl('data:text/html,<svg onload=alert(1)>'), '')
  assert.equal(sanitizeIconUrl('//evil.example/icon.png'), '')
  assert.equal(sanitizeIconUrl('/../etc/passwd'), '')
  assert.equal(sanitizeIconUrl('/icon"><script>'), '')
})

test('getSiteEmoji is deterministic for a given site ID', () => {
  const first = getSiteEmoji('yunpiao-blog')
  const second = getSiteEmoji('yunpiao-blog')
  assert.equal(first, second)
  assert.ok(first.length > 0)
})

test('filterCategories filters by search query and category while excluding unsafe URLs', () => {
  const sample = [
    {
      id: 'cat-a',
      name: '公网服务',
      icon: '🌐',
      sites: [
        { id: 's1', name: '云飘博客', url: 'https://blog.yunpiao.site/', description: '个人技术博客' },
        { id: 's2', name: 'Unsafe', url: 'javascript:alert(1)', description: 'should be dropped' }
      ]
    },
    {
      id: 'cat-b',
      name: '开发工具',
      icon: '🛠️',
      sites: [
        { id: 's3', name: 'GitHub', url: 'https://github.com/yunpiao', description: '代码托管平台' }
      ]
    }
  ]

  const all = filterCategories(sample)
  assert.equal(all.length, 2)
  assert.equal(all[0].sites.length, 1)
  assert.equal(all[0].sites[0].id, 's1')
  assert.equal(countTotalSites(sample), 2)

  const byQuery = filterCategories(sample, { query: 'GITHUB' })
  assert.equal(byQuery.length, 1)
  assert.equal(byQuery[0].id, 'cat-b')
  assert.equal(byQuery[0].sites[0].id, 's3')

  const byCategoryName = filterCategories(sample, { query: '公网' })
  assert.equal(byCategoryName.length, 1)
  assert.equal(byCategoryName[0].id, 'cat-a')

  const byCategoryFilter = filterCategories(sample, { categoryId: 'cat-b' })
  assert.equal(byCategoryFilter.length, 1)
  assert.equal(byCategoryFilter[0].id, 'cat-b')

  const noMatch = filterCategories(sample, { query: 'definitely-no-match-xyz' })
  assert.equal(noMatch.length, 0)
})

test('isEditableTarget detects form fields and contenteditable targets', () => {
  assert.equal(isEditableTarget({ tagName: 'INPUT' }), true)
  assert.equal(isEditableTarget({ tagName: 'textarea' }), true)
  assert.equal(isEditableTarget({ tagName: 'SELECT' }), true)
  assert.equal(isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true)
  assert.equal(isEditableTarget({ tagName: 'BODY', isContentEditable: false }), false)
  assert.equal(isEditableTarget(null), false)
})

test('mockData contract: valid schema, unique IDs, safe URLs and icons', () => {
  assert.ok(Array.isArray(mockData.categories) && mockData.categories.length > 0)
  const categoryIds = new Set()
  const siteIds = new Set()

  for (const cat of mockData.categories) {
    assert.ok(cat.id && typeof cat.id === 'string')
    assert.ok(!categoryIds.has(cat.id), `duplicate category id: ${cat.id}`)
    categoryIds.add(cat.id)
    assert.ok(Array.isArray(cat.sites))

    for (const site of cat.sites) {
      assert.ok(site.id && typeof site.id === 'string')
      assert.ok(!siteIds.has(site.id), `duplicate site id: ${site.id}`)
      siteIds.add(site.id)
      assert.ok(site.name && typeof site.name === 'string')
      assert.equal(isSafeHttpUrl(site.url), true, `unsafe url in mock_data.js: ${site.url}`)
      if (site.icon) {
        assert.ok(sanitizeIconUrl(site.icon), `unsafe icon in mock_data.js: ${site.icon}`)
      }
    }
  }
})

test('source files have no v-html/innerHTML XSS sinks, enforce rel=noopener noreferrer, and avoid token leaks', () => {
  const srcFiles = walkFiles(path.join(ROOT, 'src'), ['.vue', '.js', '.mjs'])
  assert.ok(srcFiles.length > 0)

  for (const file of srcFiles) {
    const relPath = path.relative(ROOT, file)
    const content = fs.readFileSync(file, 'utf8')
    assert.ok(!content.includes('v-html'), `${relPath} must not use v-html`)
    assert.ok(!content.includes('innerHTML'), `${relPath} must not use innerHTML`)
    assert.ok(!content.includes('VITE_GITHUB_TOKEN.substring'), `${relPath} must not leak GitHub token prefix`)

    // Every target="_blank" anchor tag must include rel="noopener noreferrer"
    const anchorMatches = content.matchAll(/<a\b[^>]*target="_blank"[^>]*>/gs)
    for (const match of anchorMatches) {
      assert.ok(
        match[0].includes('rel="noopener noreferrer"'),
        `${relPath} has target="_blank" link missing rel="noopener noreferrer": ${match[0]}`
      )
    }

    // Every window.open(..., '_blank', ...) must include noopener,noreferrer
    const openMatches = content.matchAll(/window\.open\(([^;)]+)\)/gs)
    for (const match of openMatches) {
      if (match[1].includes('_blank')) {
        assert.ok(
          match[1].includes('noopener') && match[1].includes('noreferrer'),
          `${relPath} has window.open(..., '_blank') missing noopener,noreferrer`
        )
      }
    }
  }
})
