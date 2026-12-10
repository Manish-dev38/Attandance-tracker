import assert from 'node:assert/strict'
import test from 'node:test'
import { trendDays } from '../shared/screentime'

test('trend produces seven days ending today', () => {
  const trend = trendDays([], '2026-12-10')
  assert.equal(trend.length, 7)
  assert.equal(trend[6].date, '2026-12-10')
  assert.equal(trend[0].date, '2026-12-04')
})

test('trend sums minutes per day and marks missing days as not shared', () => {
  const trend = trendDays([
    { usage_date: '2026-12-10', minutes: 30 },
    { usage_date: '2026-12-10', minutes: 15 },
    { usage_date: '2026-12-09', minutes: 60 },
  ], '2026-12-10')
  assert.equal(trend[6].minutes, 45)
  assert.equal(trend[6].shared, true)
  assert.equal(trend[5].minutes, 60)
  assert.equal(trend[4].minutes, 0)
  assert.equal(trend[4].shared, false)
})
