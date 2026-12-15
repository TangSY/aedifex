'use client'

import { formatNumber, parseLocalizedNumber, useLocale } from '@aedifex/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { lingoUnitSpec, measurementHint, parseMeasurement } from '../../../lib/measurement-parser'
import { isTypingTarget } from '../../../lib/typing-target'
import { useLinearDisplay } from '../../../lib/use-linear-display'
import { cn } from '../../../lib/utils'
import { useNumberGesture } from './use-number-gesture'

interface MetricControlProps {
  label: React.ReactNode
  value: number
  onChange: (value: number) => void
  onCommit?: (value: number) => void
  onCancel?: () => void
  min?: number
  max?: number
  precision?: number
  step?: number
  className?: string
  unit?: string
  restoreOnCommit?: boolean
}

export function parseMetricInput(
  text: string,
  unit: string,
  options: { isImperial: boolean; locale: string; parseUnit?: string },
): number | null {
  const spec = lingoUnitSpec(unit)
  return spec
    ? parseMeasurement(text, spec, {
        bareUnit: options.parseUnit ?? spec.unitId,
        locale: options.locale,
        system: options.isImperial ? 'us' : 'metric',
      })
    : parseLocalizedNumber(text, options.locale)
}

export function formatMetricInputValue(value: number, precision: number, locale: string): string {
  return formatNumber(roundMetricValueForDisplay(value, precision), {
    locale,
    min: precision,
    max: precision,
  })
}

export function roundMetricValueForDisplay(value: number, precision: number): number {
  const rounded = Number(
    formatNumber(value, {
      locale: 'en',
      min: precision,
      max: precision,
      useGrouping: false,
    }),
  )
  return Number.isFinite(rounded) ? rounded : value
}

export function MetricControl({
  label,
  value,
  onChange,
  onCommit,
  onCancel,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  precision: storedPrecision = 2,
  step: storedStep = 1,
  className,
  unit = '',
  restoreOnCommit = true,
}: MetricControlProps) {
  const locale = useLocale()
  const {
    isImperial,
    displayUnit,
    parseUnit,
    precision,
    step,
    toDisplay: toDisplayValue,
    toStored: toStoredValue,
  } = useLinearDisplay(unit, storedPrecision, storedStep)

  const clamp = useCallback(
    (val: number) => {
      return Math.min(Math.max(val, min), max)
    },
    [min, max],
  )
  const roundStoredValueForDisplayPrecision = useCallback(
    (storedValue: number) =>
      clamp(toStoredValue(roundMetricValueForDisplay(toDisplayValue(storedValue), precision))),
    [clamp, precision, toDisplayValue, toStoredValue],
  )

  const {
    isEditing,
    isDragging,
    shown,
    valueRef,
    begin,
    cancel,
    commit,
    nudge,
    update,
    pointerHandlers,
    ownsPointer,
  } = useNumberGesture({ value, onChange, onCommit, onCancel, restoreOnCommit })
  const displayValue = toDisplayValue(shown)
  const formatDisplayValue = useCallback(
    (nextValue: number) => formatMetricInputValue(nextValue, precision, locale),
    [locale, precision],
  )

  const [isHovered, setIsHovered] = useState(false)
  const [inputValue, setInputValue] = useState(() => formatDisplayValue(displayValue))
  const startXRef = useRef(0)
  const startValueRef = useRef(0)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isEditing) {
      setInputValue(formatDisplayValue(displayValue))
    }
  }, [displayValue, formatDisplayValue, isEditing])

  const stepSize = useCallback(
    (event: { shiftKey: boolean; altKey: boolean }) =>
      toStoredValue(step * (event.shiftKey ? 10 : event.altKey ? 0.1 : 1)),
    [toStoredValue, step],
  )
  useEffect(() => {
    const container = containerRef.current
    if (!container || isEditing || isDragging) return
    const adjust = (event: KeyboardEvent | WheelEvent, direction: number) => {
      event.preventDefault()
      const next = roundStoredValueForDisplayPrecision(
        valueRef.current + direction * stepSize(event),
      )
      if (Math.abs(next - valueRef.current) > 1e-6) nudge(next)
    }
    const handleWheel = (event: WheelEvent) => {
      if (event.deltaY) adjust(event, event.deltaY < 0 ? 1 : -1)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isHovered || event.defaultPrevented || isTypingTarget(event.target)) return
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown')
        adjust(event, event.key === 'ArrowUp' ? 1 : -1)
    }
    container.addEventListener('wheel', handleWheel, { passive: false })
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      container.removeEventListener('wheel', handleWheel)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [
    isEditing,
    isDragging,
    isHovered,
    nudge,
    roundStoredValueForDisplayPrecision,
    stepSize,
    valueRef,
  ])

  const handlePointerDown = (event: React.PointerEvent) => {
    if (!begin(event)) return
    startXRef.current = event.clientX
    startValueRef.current = value
  }
  const handlePointerMove = (event: React.PointerEvent) => {
    if (!ownsPointer(event)) return
    const delta = (event.clientX - startXRef.current) * stepSize(event)
    const next = roundStoredValueForDisplayPrecision(startValueRef.current + delta)
    if (Math.abs(next - valueRef.current) > 1e-6) update(next)
  }

  const handleValueClick = () => {
    if (begin()) setInputValue(formatDisplayValue(toDisplayValue(value)))
  }

  const parseValue = useCallback(
    (text: string) => {
      const spec = lingoUnitSpec(unit)
      const parsed = parseMetricInput(text, unit, { isImperial, locale, parseUnit })
      const stored = parsed === null ? null : spec ? parsed : toStoredValue(parsed)
      return stored === null ? null : clamp(stored)
    },
    [unit, locale, isImperial, parseUnit, clamp, toStoredValue],
  )
  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setInputValue(event.target.value)
    update(parseValue(event.target.value), false)
  }
  const submitValue = () => commit(parseValue(inputValue))

  const spec = lingoUnitSpec(unit)
  const hint =
    isEditing && spec
      ? measurementHint(inputValue, spec, {
          bareUnit: parseUnit ?? spec.unitId,
          system: isImperial ? 'us' : 'metric',
          locale,
          displayUnit: parseUnit ?? spec.unitId,
          precision,
          clamp,
        })
      : null

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      submitValue()
    } else if (e.key === 'Escape') {
      e.stopPropagation()
      cancel()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      const direction = e.key === 'ArrowUp' ? 1 : -1
      const next = clamp(valueRef.current + direction * stepSize(e))
      update(next)
      setInputValue(formatDisplayValue(toDisplayValue(next)))
    }
  }

  return (
    <div
      className={cn(
        'group flex h-10 w-full items-center justify-between rounded-lg border border-border/50 px-3 text-sm transition-colors',
        isDragging
          ? 'bg-black/8 dark:bg-[#3e3e3e]'
          : 'bg-black/4 dark:bg-[#2C2C2E] hover:bg-black/8 dark:hover:bg-[#3e3e3e]',
        className,
      )}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      ref={containerRef}
    >
      <div
        className={cn(
          'touch-none select-none truncate text-muted-foreground transition-colors',
          isDragging
            ? 'cursor-ew-resize text-foreground'
            : 'hover:cursor-ew-resize hover:text-foreground',
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        {...pointerHandlers}
      >
        {label}
      </div>

      <div className="flex shrink-0 justify-end">
        {isEditing ? (
          <div className="flex items-center">
            {hint && (
              <span className="mr-1.5 shrink-0 whitespace-nowrap text-[11px] text-muted-foreground/50 tabular-nums">
                {hint}
              </span>
            )}
            <input
              autoFocus
              className="w-full bg-transparent p-0 text-right font-mono text-foreground outline-none selection:bg-primary/30"
              onBlur={submitValue}
              onChange={handleInputChange}
              onKeyDown={handleInputKeyDown}
              type="text"
              value={inputValue}
            />
            {displayUnit && (
              <span
                className={cn(
                  'ml-[1px] transition-opacity duration-150',
                  hint ? 'opacity-0' : 'text-muted-foreground/40',
                )}
              >
                {displayUnit}
              </span>
            )}
          </div>
        ) : (
          <div
            className="flex w-full cursor-text items-center justify-end text-foreground transition-colors hover:text-primary"
            onClick={handleValueClick}
          >
            <span className="font-mono tabular-nums tracking-tight">
              {formatDisplayValue(displayValue)}
            </span>
            {displayUnit && <span className="ml-[1px] text-muted-foreground">{displayUnit}</span>}
          </div>
        )}
      </div>
    </div>
  )
}
