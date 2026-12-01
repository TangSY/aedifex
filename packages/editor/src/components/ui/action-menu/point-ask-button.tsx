'use client'

import { useAedifexI18n, useHasPointAskHandler } from '@aedifex/core'
import { MessageSquarePlus } from 'lucide-react'
import type { ReactNode } from 'react'
import { canPoint, enterPointMode, leavePointMode } from '../../../lib/point-ask/session'
import { cn } from '../../../lib/utils'
import useEditor from '../../../store/use-editor'
import { usePointAsk } from '../../../store/use-point-ask'
import { visibleScene } from '../../../store/view-layout'
import { ActionButton } from './action-button'

export function PointAskButton({ icon }: { icon?: ReactNode }) {
  const i18n = useAedifexI18n()
  const available = useHasPointAskHandler()
  const active = usePointAsk((s) => s.active)
  const sceneVisible = useEditor((s) => visibleScene(s) !== null)
  if (!((available && sceneVisible) || active)) return null
  const label = i18n._({ id: 'editor.actionMenu.pointAskButton.comment', message: 'Comment' })
  return (
    <ActionButton
      className={cn(
        'group text-muted-foreground',
        active
          ? 'bg-[#a99bff]/20 text-[#5d49df] dark:text-[#c9c1ff] dark:hover:text-accent-foreground'
          : 'hover:bg-[#a99bff]/15 hover:text-[#5d49df] dark:hover:text-[#c9c1ff]',
      )}
      data-guide-target="mode-point-ask"
      isActive={active}
      label={label}
      onClick={() => {
        if (active) leavePointMode()
        else if (canPoint()) enterPointMode(true)
      }}
      shortcut="C"
      size="icon"
      tooltipContent={<p>{label} (C)</p>}
      variant="ghost"
    >
      {icon ?? <MessageSquarePlus aria-hidden className="h-5 w-5" />}
    </ActionButton>
  )
}
