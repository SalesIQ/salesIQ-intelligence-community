'use client'

import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import TiptapLink from '@tiptap/extension-link'
import TiptapImage from '@tiptap/extension-image'
import { TextStyle } from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import { useEffect, useCallback } from 'react'

interface Props {
  value: string
  onChange: (html: string) => void
}

/**
 * Upload a base64 image to Supabase Storage and return the public URL.
 */
async function uploadBase64Image(base64: string, contentType: string): Promise<string | null> {
  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base64, contentType }),
    })
    const data = await res.json()
    return data.success ? data.url : null
  } catch {
    return null
  }
}

/**
 * Find all base64 images in HTML and replace them with uploaded URLs.
 */
async function replaceBase64Images(html: string): Promise<string> {
  const regex = /src="data:(image\/[^;]+);base64,([^"]+)"/g
  const matches: { full: string; contentType: string; base64: string }[] = []

  let match
  while ((match = regex.exec(html)) !== null) {
    matches.push({ full: match[0], contentType: match[1], base64: match[2] })
  }

  if (matches.length === 0) return html

  let result = html
  for (const m of matches) {
    const url = await uploadBase64Image(m.base64, m.contentType)
    if (url) {
      result = result.replace(m.full, `src="${url}"`)
    }
  }

  return result
}

function ToolbarButton({
  active,
  onClick,
  children,
  title,
}: {
  active?: boolean
  onClick: () => void
  children: React.ReactNode
  title?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`px-2 py-1 rounded text-xs transition ${active ? 'bg-[var(--btn-secondary-bg)] text-white' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--border-color)]'}`}
    >
      {children}
    </button>
  )
}

export default function SignatureEditor({ value, onChange }: Props) {
  const processAndEmit = useCallback(
    async (html: string) => {
      // Check if HTML contains base64 images
      if (html.includes('data:image/')) {
        const processed = await replaceBase64Images(html)
        onChange(processed)
      } else {
        onChange(html)
      }
    },
    [onChange],
  )

  const editor = useEditor({
    // Required for Next.js App Router: defer DOM construction to the client
    // mount, otherwise SSR ↔ client hydration mismatches.
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Underline,
      TextStyle,
      Color,
      TiptapLink.configure({
        openOnClick: false,
        HTMLAttributes: { class: 'text-[var(--indigo-text)] underline' },
      }),
      TiptapImage.configure({ HTMLAttributes: { class: 'max-w-full h-auto' } }),
    ],
    content: value,
    editorProps: {
      attributes: {
        class:
          'min-h-[100px] px-3 py-3 text-sm text-[var(--text-primary)] outline-none prose prose-invert prose-sm max-w-none [&_img]:max-w-full [&_img]:h-auto',
      },
      // Handle pasted images from clipboard
      handlePaste: (view, event) => {
        const items = event.clipboardData?.items
        if (!items) return false

        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            event.preventDefault()
            const file = item.getAsFile()
            if (!file) continue

            const reader = new FileReader()
            reader.onload = async () => {
              const dataUrl = reader.result as string
              const [header, base64] = dataUrl.split(',')
              const contentType = header.match(/data:(.*);/)?.[1] || 'image/png'

              // Upload immediately
              const url = await uploadBase64Image(base64, contentType)
              if (url) {
                view.dispatch(
                  view.state.tr.replaceSelectionWith(
                    view.state.schema.nodes.image.create({ src: url }),
                  ),
                )
              }
            }
            reader.readAsDataURL(file)
            return true
          }
        }

        // For HTML paste (e.g., from Outlook), let it paste then process base64
        setTimeout(async () => {
          const html = view.dom.innerHTML
          if (html.includes('data:image/')) {
            const processed = await replaceBase64Images(html)
            if (processed !== html) {
              const editorInstance = (
                view as unknown as { editor?: { commands: { setContent: (c: string) => void } } }
              ).editor
              if (editorInstance) {
                editorInstance.commands.setContent(processed)
              }
            }
          }
        }, 500)

        return false
      },
      // Handle dropped images
      handleDrop: (view, event) => {
        const files = event.dataTransfer?.files
        if (!files?.length) return false

        for (const file of Array.from(files)) {
          if (file.type.startsWith('image/')) {
            event.preventDefault()
            const reader = new FileReader()
            reader.onload = async () => {
              const dataUrl = reader.result as string
              const [header, base64] = dataUrl.split(',')
              const contentType = header.match(/data:(.*);/)?.[1] || 'image/png'

              const url = await uploadBase64Image(base64, contentType)
              if (url) {
                const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })
                if (pos) {
                  view.dispatch(
                    view.state.tr.insert(
                      pos.pos,
                      view.state.schema.nodes.image.create({ src: url }),
                    ),
                  )
                }
              }
            }
            reader.readAsDataURL(file)
            return true
          }
        }
        return false
      },
    },
    onUpdate: ({ editor: e }) => {
      processAndEmit(e.getHTML())
    },
  })

  // Sync external value changes
  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  if (!editor) return null

  function addLink() {
    const url = prompt('URL du lien :')
    if (url) {
      editor?.chain().focus().setLink({ href: url }).run()
    }
  }

  function handleFileUpload() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return

      const reader = new FileReader()
      reader.onload = async () => {
        const dataUrl = reader.result as string
        const [header, base64] = dataUrl.split(',')
        const contentType = header.match(/data:(.*);/)?.[1] || 'image/png'

        const url = await uploadBase64Image(base64, contentType)
        if (url) {
          editor?.chain().focus().setImage({ src: url }).run()
        }
      }
      reader.readAsDataURL(file)
    }
    input.click()
  }

  return (
    <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5 border-b border-[var(--border-color)]">
        <ToolbarButton
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="Gras"
        >
          <strong>B</strong>
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="Italique"
        >
          <em>I</em>
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Souligné"
        >
          <span className="underline">U</span>
        </ToolbarButton>

        <div className="w-px h-4 bg-[var(--border-color)] mx-1" />

        <ToolbarButton
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title="Liste"
        >
          &#8226;
        </ToolbarButton>

        <div className="w-px h-4 bg-[var(--border-color)] mx-1" />

        <ToolbarButton active={editor.isActive('link')} onClick={addLink} title="Lien">
          &#128279;
        </ToolbarButton>
        <ToolbarButton onClick={handleFileUpload} title="Ajouter une image">
          &#128247;
        </ToolbarButton>

        <div className="w-px h-4 bg-[var(--border-color)] mx-1" />

        <label className="flex items-center gap-1 cursor-pointer px-1" title="Couleur du texte">
          <span className="text-[10px] text-[var(--text-tertiary)]">A</span>
          <input
            type="color"
            className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer"
            onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
          />
        </label>

        <ToolbarButton
          onClick={() => editor.chain().focus().unsetColor().run()}
          title="Reset couleur"
        >
          <span className="text-[10px]">&#8634;</span>
        </ToolbarButton>
      </div>

      {/* Editor */}
      <EditorContent editor={editor} />
    </div>
  )
}
