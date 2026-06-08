'use client'

import { useState, useEffect, useRef } from 'react'

interface Notification {
  id: string
  type: string
  title: string
  message: string | null
  href: string | null
  is_read: boolean
  created_at: string
}

const TYPE_ICONS: Record<string, string> = {
  reply_received: '💬',
  enrichment_done: '✓',
  deal_created: '📊',
  cadence_completed: '✅',
}

export default function NotificationBell() {
  const [open, setOpen] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetchNotifications()
    const interval = setInterval(fetchNotifications, 30000) // poll every 30s
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    if (open) document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  async function fetchNotifications() {
    try {
      const res = await fetch('/api/notifications')
      const data = await res.json()
      setNotifications(data.notifications || [])
      setUnreadCount(data.unreadCount || 0)
    } catch {}
  }

  async function markAllRead() {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: 'all' }),
    })
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    setUnreadCount(0)
  }

  function timeAgo(dateStr: string) {
    const mins = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000)
    if (mins < 60) return `${mins}m`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `${hours}h`
    return `${Math.floor(hours / 24)}j`
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setOpen(!open)}
        className="relative flex items-center justify-center w-8 h-8 rounded-lg text-[var(--sidebar-text)] hover:text-[var(--sidebar-text-hover)] hover:bg-white/5 transition"
      >
        <svg
          className="w-4 h-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0"
          />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 px-1 text-[9px] font-bold text-white flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute bottom-full left-0 mb-2 w-80 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] shadow-2xl shadow-black/40 overflow-hidden z-50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-color)]">
            <p className="text-xs font-semibold text-[var(--text-primary)]">Notifications</p>
            {unreadCount > 0 && (
              <button
                onClick={markAllRead}
                className="text-[10px] text-[var(--indigo-text)] hover:underline"
              >
                Tout marquer lu
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-xs text-[var(--text-tertiary)] text-center">
                Aucune notification
              </p>
            ) : (
              notifications.map((n) => (
                <a
                  key={n.id}
                  href={n.href || '#'}
                  onClick={() => setOpen(false)}
                  className={`flex gap-3 px-4 py-3 border-b border-[var(--border-color)]/50 hover:bg-[var(--bg-card-hover)] transition ${
                    !n.is_read ? 'bg-[var(--bg-input)]' : ''
                  }`}
                >
                  <span className="text-sm shrink-0 mt-0.5">{TYPE_ICONS[n.type] || '•'}</span>
                  <div className="flex-1 min-w-0">
                    <p
                      className={`text-xs truncate ${!n.is_read ? 'font-medium text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'}`}
                    >
                      {n.title}
                    </p>
                    {n.message && (
                      <p className="text-[10px] text-[var(--text-tertiary)] truncate mt-0.5">
                        {n.message}
                      </p>
                    )}
                  </div>
                  <span className="text-[9px] text-[var(--text-tertiary)] shrink-0 mt-0.5">
                    {timeAgo(n.created_at)}
                  </span>
                </a>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
