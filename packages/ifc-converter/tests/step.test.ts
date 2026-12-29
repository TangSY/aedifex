import { expect, test } from 'bun:test'
import { enumValue, formatValue } from '../src/export/step'

test('STEP enumeration literals contain one uppercase identifier', () => {
  for (const value of ['ROOF', 'DOUBLE_DOOR_SINGLE_SWING', 'TYPE_2']) {
    expect(formatValue(enumValue(value))).toBe(`.${value}.`)
  }
  for (const value of [undefined, '', '1TYPE', 'Roof', 'TWO WORDS', 'A.B']) {
    expect(formatValue(enumValue(value))).toBe('.NOTDEFINED.')
  }
})
