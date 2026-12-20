import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  isLocalHost,
  isValidCustomDomain,
  isValidSubdomain,
  normalizeCustomDomain,
  normalizeHost,
  subdomainFromHost,
} from '../src/lib/domains.js'
import { makeShopSlug } from '../src/lib/identifiers.js'
import { effectivePlatformRole, platformCanManage } from '../src/lib/platformAccess.js'
import {
  lookupTxtRecords,
  txtRecordMatches,
  verificationRecord,
  verificationToken,
} from '../src/lib/domainVerification.js'

test('normalises hosts before tenant resolution', () => {
  assert.equal(normalizeHost('Maison.Cakes.Example.COM.'), 'maison.cakes.example.com')
  assert.equal(normalizeHost('cakeatelier.test:5173'), 'cakeatelier.test')
  assert.equal(normalizeHost('www.cakeatelier.test'), 'cakeatelier.test')
})

test('local and apex hosts never guess a tenant', () => {
  assert.equal(isLocalHost('localhost:4000'), true)
  assert.equal(isLocalHost('127.0.0.1'), true)
  assert.equal(isLocalHost('shop.localhost'), true)
  assert.equal(isLocalHost('cakeatelier.test'), false)

  assert.equal(subdomainFromHost('atelier.cakeatelier.test'), 'atelier')
  assert.equal(subdomainFromHost('cakeatelier.test'), null)
  assert.equal(subdomainFromHost('localhost'), null)
})

test('validates platform subdomains and custom domains', () => {
  assert.equal(isValidSubdomain('the-cake-atelier'), true)
  // Mixed case is accepted because the service normalises before validating.
  assert.equal(isValidSubdomain('The-Cake-Atelier'), true)
  assert.equal(isValidSubdomain('ab'), false)
  assert.equal(isValidSubdomain('admin'), false)
  assert.equal(isValidSubdomain('www'), false)
  assert.equal(isValidSubdomain('bad_underscore'), false)

  assert.equal(isValidCustomDomain('cakes.example.com'), true)
  // A leading www. is canonicalised away before validation.
  assert.equal(isValidCustomDomain('www.cakes.example.com'), false)
  assert.equal(isValidCustomDomain(normalizeCustomDomain('www.cakes.example.com')), true)
  assert.equal(isValidCustomDomain('https://cakes.example.com'), false)
  assert.equal(isValidCustomDomain('cakes.example.com/menu'), false)
  assert.equal(isValidCustomDomain('localhost'), false)
  assert.equal(normalizeCustomDomain('Cakes.Example.com.'), 'cakes.example.com')
})

test('generates URL-safe shop slugs', () => {
  assert.equal(makeShopSlug('The Cake Atelier'), 'the-cake-atelier')
  assert.equal(makeShopSlug('  Crème & Crumb  '), 'creme-crumb')
  assert.equal(makeShopSlug('---'), '')
  assert.ok(makeShopSlug('a'.repeat(80)).length <= 60)
})

test('platform roles default conservatively and gate mutations', () => {
  assert.equal(effectivePlatformRole({ isPlatformAdmin: true, platformRole: 'OWNER' }), 'OWNER')
  assert.equal(effectivePlatformRole({ isPlatformAdmin: true, platformRole: 'ADMIN' }), 'ADMIN')
  assert.equal(effectivePlatformRole({ isPlatformAdmin: true, platformRole: 'SUPPORT' }), 'SUPPORT')
  assert.equal(effectivePlatformRole({ isPlatformAdmin: true, platformRole: null }), 'SUPPORT')
  assert.equal(effectivePlatformRole({ isPlatformAdmin: false, platformRole: 'OWNER' }), null)

  assert.equal(platformCanManage('OWNER'), true)
  assert.equal(platformCanManage('ADMIN'), true)
  assert.equal(platformCanManage('SUPPORT'), false)
  assert.equal(platformCanManage(null), false)
})

test('derives a stable, shop-specific DNS verification record', () => {
  const record = verificationRecord('shop_1', 'Cakes.Example.com')
  assert.equal(record.type, 'TXT')
  assert.equal(record.host, '_atelier-verify.cakes.example.com')
  assert.match(record.value, /^atelier-verify=[a-f0-9]{32}$/)
  assert.equal(record.value, `atelier-verify=${verificationToken('shop_1', 'cakes.example.com')}`)
  assert.equal(record.value, verificationRecord('shop_1', 'cakes.example.com').value)

  assert.notEqual(
    verificationToken('shop_1', 'cakes.example.com'),
    verificationToken('shop_2', 'cakes.example.com'),
  )
  assert.notEqual(
    verificationToken('shop_1', 'cakes.example.com'),
    verificationToken('shop_1', 'other.example.com'),
  )
})

test('matches only the exact TXT value', () => {
  const expected = verificationRecord('shop_1', 'cakes.example.com').value
  assert.equal(txtRecordMatches([expected], expected), true)
  assert.equal(txtRecordMatches([` ${expected} `], expected), true)
  assert.equal(txtRecordMatches(['atelier-verify=someone-else'], expected), false)
  assert.equal(txtRecordMatches([], expected), false)
  assert.equal(txtRecordMatches(null, expected), false)
  assert.equal(txtRecordMatches([expected], ''), false)
})

test('treats DNS failures as an unverified domain', async () => {
  const values = await lookupTxtRecords('_atelier-verify.example.com', async () => {
    throw Object.assign(new Error('queryTxt ENOTFOUND'), { code: 'ENOTFOUND' })
  })
  assert.deepEqual(values, [])

  const chunks = await lookupTxtRecords('_atelier-verify.example.com', async () => [
    ['atelier-verify=', 'abc'],
    ['unrelated'],
  ])
  assert.deepEqual(chunks, ['atelier-verify=abc', 'unrelated'])
})
