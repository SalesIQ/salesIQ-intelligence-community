'use client'

import { useState } from 'react'

interface Props {
  text: string
  limit?: number
  className?: string
}

export default function ExpandableText({
  text,
  limit = 100,
  className = 'text-xs text-[var(--text-secondary)] leading-relaxed',
}: Props) {
  const [expanded, setExpanded] = useState(false)
  const isLong = text.length > limit

  if (!isLong) {
    return <p className={className}>{text}</p>
  }

  return (
    <div>
      <p className={className}>
        {expanded ? text : `${text.slice(0, limit)}...`}{' '}
        <button
          onClick={() => setExpanded((v) => !v)}
          className="text-[var(--indigo-text)] hover:text-[var(--indigo-text)] transition-colors whitespace-nowrap"
        >
          {expanded ? 'Voir moins' : 'Voir plus'}
        </button>
      </p>
    </div>
  )
}
