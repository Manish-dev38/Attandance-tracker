import assert from 'node:assert/strict'
import test from 'node:test'
import { parseTimetablePaste } from '../shared/timetable-paste'

const sample = `MON 1=CN 2=DevOps 3=DAA 4=PPL 5-7="CN LAB(324)"
TUE 1=CG 2=IPR 3=DAA 4=DevOps 5=CN 6=CG 7=PPL
WED 1=DAA 2=CN 3=CG 4=DevOps 5-7="DevOps Lab(124)"
THU 1-4="ACS LAB" 5=IPR 6=PPL 7=SPORTS
FRI 1=DevOps 2=CG 3=IPR 4=LIB! 5=PPL 6=DAA 7=CG
SAT 1=PPL 2=CN 3-4="Flutter LAB(124)" 5=DevOps 6=DAA 7=LIB!`

test('parses assignments and keeps lab ranges as blocks', () => {
  const slots = parseTimetablePaste(sample)
  assert.equal(slots.length, 34)
  assert.equal(slots.filter((s) => s.startPeriod !== s.endPeriod).length, 4)
  const mondayLab = slots.find((s) => s.weekday === 1 && s.startPeriod === 5 && s.endPeriod === 7)
  assert.equal(mondayLab?.label, 'CN LAB')
  assert.equal(mondayLab?.room, '324')
  assert.equal(mondayLab?.isClass, true)
})

test('marks LIB and SPORTS as non-class', () => {
  const slots = parseTimetablePaste(sample)
  assert.equal(slots.find((s) => s.weekday === 5 && s.startPeriod === 4)?.isClass, false)
  assert.equal(slots.find((s) => s.weekday === 4 && s.startPeriod === 7)?.isClass, false)
  assert.equal(slots.find((s) => s.weekday === 1 && s.startPeriod === 1)?.isClass, true)
})

test('rejects overlapping assignments', () => {
  assert.throws(() => parseTimetablePaste('MON 1=CN 1=DevOps'), /Overlapping/)
})

test('ignores comments and blank lines', () => {
  const slots = parseTimetablePaste('# term timetable\n\nMON 1=CN\n')
  assert.equal(slots.length, 1)
})
