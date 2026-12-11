/**
 * LoreRichTextEditor — TipTap rich text for wiki + story transcripts.
 * Location: src/app/lorekeeper/workspace/LoreRichTextEditor.tsx
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Image as ImageIcon,
  LinkSimple,
  ListBullets,
  ListNumbers,
  Quotes,
  TextB,
  TextH,
  TextItalic,
  TextStrikethrough,
} from '@phosphor-icons/react';
import { Button } from '../../../shared/ui/button';
import { publishHostAsset } from '../../../infrastructure/host/host-library-http';
import { getHostAuthBaseUrl } from '../../../lib/hostAuthBridge';
import { toast } from 'sonner';

function looksLikeHtml(value: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(value.trim());
}

function toEditorHtml(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  if (looksLikeHtml(raw)) return value;
  return raw
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block
        .split('\n')
        .map((line) => line.replace(/^#+\s*/, '').trim())
        .filter(Boolean);
      if (lines.length === 0) return '';
      return `<p>${lines.join('<br>')}</p>`;
    })
    .filter(Boolean)
    .join('');
}

export function hostAssetUrl(assetId: string): string {
  const base = getHostAuthBaseUrl() ?? '';
  return `${base}/api/v1/assets/${encodeURIComponent(assetId)}`;
}

export function LoreRichTextEditor({
  value,
  onChange,
  placeholder = 'Schreiben…',
  minHeightClass = 'min-h-[22rem]',
  ariaLabel = 'Rich-Text-Editor',
  allowImages = true,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeightClass?: string;
  ariaLabel?: string;
  allowImages?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { class: 'lore-rte-link' },
      }),
      Image.configure({
        HTMLAttributes: { class: 'lore-rte-image' },
      }),
      Placeholder.configure({ placeholder }),
    ],
    content: toEditorHtml(value),
    editorProps: {
      attributes: {
        class: `lore-rte-prose outline-none ${minHeightClass}`,
        'aria-label': ariaLabel,
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML());
    },
  });

  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    const next = toEditorHtml(value);
    if (next && next !== current && value !== current) {
      editor.commands.setContent(next, { emitUpdate: false });
    }
    if (!value && current !== '<p></p>') {
      editor.commands.clearContent(false);
    }
  }, [value, editor]);

  const insertImage = async (file: File) => {
    if (uploading.current) return;
    uploading.current = true;
    try {
      const published = await publishHostAsset(file);
      editor?.chain().focus().setImage({ src: published.url || hostAssetUrl(published.assetId) }).run();
      toast.success('Bild eingefügt');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bild-Upload fehlgeschlagen');
    } finally {
      uploading.current = false;
    }
  };

  if (!editor) return null;

  return (
    <div className="lore-rte">
      <div className="lore-rte-toolbar" role="toolbar" aria-label="Formatierung">
        <ToolbarBtn
          label="Fett"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <TextB size={16} aria-hidden />
        </ToolbarBtn>
        <ToolbarBtn
          label="Kursiv"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <TextItalic size={16} aria-hidden />
        </ToolbarBtn>
        <ToolbarBtn
          label="Durchgestrichen"
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <TextStrikethrough size={16} aria-hidden />
        </ToolbarBtn>
        <ToolbarBtn
          label="Überschrift"
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <TextH size={16} aria-hidden />
        </ToolbarBtn>
        <ToolbarBtn
          label="Aufzählung"
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <ListBullets size={16} aria-hidden />
        </ToolbarBtn>
        <ToolbarBtn
          label="Nummerierung"
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListNumbers size={16} aria-hidden />
        </ToolbarBtn>
        <ToolbarBtn
          label="Zitat"
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
        >
          <Quotes size={16} aria-hidden />
        </ToolbarBtn>
        <ToolbarBtn
          label="Link"
          active={editor.isActive('link')}
          onClick={() => {
            const prev = editor.getAttributes('link').href as string | undefined;
            const href = window.prompt('URL', prev || 'https://');
            if (href === null) return;
            if (!href.trim()) {
              editor.chain().focus().unsetLink().run();
              return;
            }
            editor.chain().focus().extendMarkRange('link').setLink({ href: href.trim() }).run();
          }}
        >
          <LinkSimple size={16} aria-hidden />
        </ToolbarBtn>
        {allowImages ? (
          <>
            <ToolbarBtn label="Bild" onClick={() => fileRef.current?.click()}>
              <ImageIcon size={16} aria-hidden />
            </ToolbarBtn>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void insertImage(file);
              }}
            />
          </>
        ) : null}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

function ToolbarBtn({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant={active ? 'default' : 'ghost'}
      size="sm"
      className="h-9 min-w-9 px-2"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
