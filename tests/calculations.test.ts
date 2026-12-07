import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateSubject, simulate } from '../shared/calculations'
import { matchesRollSuffix, parseRollCodes } from '../shared/bulk'

const base = {
  historicalHeld: 0,
  historicalAttended: 0,
  recordedPresent: 0,
  recordedAbsent: 0,
  remainingClasses: 0,
  requiredPercentage: 75,
}

test('75% rule: 3 of 4 classes attended leaves exactly one safe future absence', () => {
  const r = calculateSubject({ ...base, recordedPresent: 3, recordedAbsent: 1, remainingClasses: 5 })
  assert.equal(r.totalHeld, 4)
  assert.equal(r.totalAttended, 3)
  assert.equal(r.percentage, 75)
  assert.equal(r.maximumFutureAbsences, 1)
  assert.equal(r.safeLeaves, 1)
  assert.equal(r.state, 'At Risk')
})

test('historical attendance is included and cancelled classes are excluded upstream', () => {
  const r = calculateSubject({ ...base, historicalHeld: 10, historicalAttended: 9, recordedPresent: 2, recordedAbsent: 1 })
  assert.equal(r.totalHeld, 13)
  assert.equal(r.totalAttended, 11)
  assert.equal(r.percentage, 84.6)
})

test('below target produces recovery classes and a critical state', () => {
  const r = calculateSubject({ ...base, recordedPresent: 2, recordedAbsent: 3, remainingClasses: 10 })
  assert.equal(r.percentage, 40)
  assert.equal(r.safeLeaves, 0)
  assert.equal(r.state, 'Critical')
  assert.equal(r.recoveryClasses, 7)
  assert.equal(r.canReachTarget, true)
})

test('impossible target is reported clearly', () => {
  const r = calculateSubject({ ...base, historicalHeld: 20, historicalAttended: 10, remainingClasses: 2 })
  assert.equal(r.canReachTarget, false)
  assert.equal(r.percentageIfAttendAll, 54.5)
  assert.equal(r.safeLeaves, 0)
})

test('100% requirement cannot be recovered', () => {
  const r = calculateSubject({ ...base, historicalHeld: 10, historicalAttended: 8, requiredPercentage: 100, remainingClasses: 5 })
  assert.equal(r.recoveryClasses, null)
  assert.equal(r.canReachTarget, false)
})

test('no fake percentages for an empty account', () => {
  const r = calculateSubject(base)
  assert.equal(r.percentage, null)
  assert.equal(r.state, 'No Data')
  assert.equal(r.safeLeaves, 0)
})

test('simulator caps missed classes at the remaining count', () => {
  assert.equal(simulate(base, 3).missedClasses, 0)
  const r = calculateSubject({ ...base, recordedPresent: 10, recordedAbsent: 2, remainingClasses: 2 })
  assert.equal(r.scenarios[3].missedClasses, 2)
  assert.equal(r.scenarios[3].projectedPercentage, 71.4)
})

test('bulk codes are split, deduplicated and capped', () => {
  const input = Array.from({ length: 210 }, (_, i) => String(i % 1000).padStart(3, '0')).join(',')
  const codes = parseRollCodes(input)
  assert.equal(codes.length, 200)
  assert.equal(new Set(codes).size, codes.length)
  assert.deepEqual(parseRollCodes('041, 052\n103 041'), ['041', '052', '103'])
})

test('three-digit codes match only the suffix of a full roll number', () => {
  assert.equal(matchesRollSuffix('2026CS041', '041'), true)
  assert.equal(matchesRollSuffix('2026CS0411', '041'), false)
  assert.equal(matchesRollSuffix(null, '041'), false)
})

test('safe leaves are floored at zero and capped at remaining classes', () => {
  const below = calculateSubject({ ...base, historicalHeld: 10, historicalAttended: 5, remainingClasses: 2 })
  assert.equal(below.safeLeaves, 0)
  const above = calculateSubject({ ...base, historicalHeld: 10, historicalAttended: 10, remainingClasses: 2 })
  assert.equal(above.safeLeaves, 2)
})
