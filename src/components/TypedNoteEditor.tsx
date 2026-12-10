"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  CheckSquare,
  GripVertical,
  Heading2,
  ImagePlus,
  List,
  Loader2,
  Quote,
  Trash2,
} from "lucide-react";
import type { StudyNote } from "@/types/note";
import { uploadNoteImage } from "@/lib/noteStorage";

interface TypedNoteEditorProps {
  note: StudyNote;
  onChange: (updated: StudyNote) => void;
}

type Block =
  | { type: "text"; text: string }
  | { type: "image"; caption: string; url: string };

const IMAGE_MD_REGEX = /!\[([^\]]*)\]\(([^)]+)\)/g;

function parseBlocks(content: string): Block[] {
  const blocks: Block[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  IMAGE_MD_REGEX.lastIndex = 0;

  while ((match = IMAGE_MD_REGEX.exec(content)) !== null) {
    const before = content.slice(lastIndex, match.index);
    if (before.length > 0 || blocks.length === 0) {
      blocks.push({ type: "text", text: before.replace(/^\n+|\n+$/g, "") });
    }
    blocks.push({
      type: "image",
      caption: match[1] || "",
      url: match[2],
    });
    lastIndex = match.index + match[0].length;
  }

  const tail = content.slice(lastIndex);
  if (tail.length > 0 || blocks.length === 0) {
    blocks.push({ type: "text", text: tail.replace(/^\n+/, "") });
  } else if (blocks[blocks.length - 1]?.type === "image") {
    blocks.push({ type: "text", text: "" });
  }

  return blocks;
}

function serializeBlocks(blocks: Block[]): string {
  return blocks
    .map((b) =>
      b.type === "text" ? b.text : `![${b.caption}](${b.url})`
    )
    .filter((part, idx, arr) => {
      if (part !== "") return true;
      // Keep single trailing/leading text block if needed
      return arr.length === 1;
    })
    .join("\n\n");
}

export default function TypedNoteEditor({
  note,
  onChange,
}: TypedNoteEditorProps) {
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeCursorRef = useRef<{
    blockIndex: number;
    start: number;
    end: number;
  }>({ blockIndex: 0, start: 0, end: 0 });
  const textareaRefs = useRef<Map<number, HTMLTextAreaElement>>(new Map());

  const noteRef = useRef(note);
  noteRef.current = note;

  const [blocks, setBlocks] = useState<Block[]>(() => parseBlocks(note.content));
  const blocksRef = useRef<Block[]>(blocks);
  const lastSyncedContentRef = useRef(note.content);
  const lastNoteIdRef = useRef(note.id);

  useEffect(() => {
    // Sync when switching notes or when external content changes (e.g. load/other source).
    if (note.id !== lastNoteIdRef.current) {
      lastNoteIdRef.current = note.id;
      const parsed = parseBlocks(note.content);
      setBlocks(parsed);
      blocksRef.current = parsed;
      lastSyncedContentRef.current = note.content;
      return;
    }
    if (note.content !== lastSyncedContentRef.current) {
      const parsed = parseBlocks(note.content);
      setBlocks(parsed);
      blocksRef.current = parsed;
      lastSyncedContentRef.current = note.content;
    }
  }, [note.id, note.content]);

  const commitBlocks = (nextBlocks: Block[]) => {
    setBlocks(nextBlocks);
    blocksRef.current = nextBlocks;
    const content = serializeBlocks(nextBlocks);
    lastSyncedContentRef.current = content;
    onChange({
      ...noteRef.current,
      content,
    });
  };

  const insertSnippet = (prefix: string, suffix = "") => {
    const { blockIndex, start, end } = activeCursorRef.current;
    const targetIdx =
      blocks[blockIndex]?.type === "text"
        ? blockIndex
        : blocks.findIndex((b) => b.type === "text");
    if (targetIdx === -1) return;

    const block = blocks[targetIdx];
    if (block.type !== "text") return;

    const selected = block.text.slice(start, end);
    const nextText =
      block.text.slice(0, start) + prefix + selected + suffix + block.text.slice(end);
    const nextBlocks = blocks.map((b, i) =>
      i === targetIdx ? { type: "text" as const, text: nextText } : b
    );
    commitBlocks(nextBlocks);

    requestAnimationFrame(() => {
      const el = textareaRefs.current.get(targetIdx);
      if (el) {
        el.focus();
        const cursor = start + prefix.length + selected.length + suffix.length;
        el.setSelectionRange(cursor, cursor);
      }
    });
  };

  const insertImagesAtCursor = async (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) =>
      f.type.startsWith("image/")
    );
    if (imageFiles.length === 0) return;

    try {
      setUploadingImage(true);
      setUploadError(null);

      const uploaded: Block[] = [];
      for (const file of imageFiles) {
        const url = await uploadNoteImage(file, noteRef.current.id);
        uploaded.push({ type: "image", caption: "", url });
      }

      const { blockIndex, start, end } = activeCursorRef.current;
      const currentBlocks = [...blocksRef.current];
      const targetIdx =
        currentBlocks[blockIndex]?.type === "text"
          ? blockIndex
          : Math.max(0, currentBlocks.length - 1);

      const target = currentBlocks[targetIdx];
      const nextBlocks: Block[] = [];

      if (!target) {
        nextBlocks.push(...uploaded, { type: "text", text: "" });
      } else {
        currentBlocks.forEach((b, idx) => {
          if (idx !== targetIdx) {
            nextBlocks.push(b);
            return;
          }
          if (b.type === "text") {
            const before = b.text.slice(0, Math.max(0, start)).trimEnd();
            const after = b.text.slice(Math.max(0, end)).trimStart();
            if (before) nextBlocks.push({ type: "text", text: before });
            nextBlocks.push(...uploaded);
            nextBlocks.push({ type: "text", text: after });
          } else {
            nextBlocks.push(b, ...uploaded);
          }
        });
      }

      if (nextBlocks.length === 0 || nextBlocks[nextBlocks.length - 1]?.type !== "text") {
        nextBlocks.push({ type: "text", text: "" });
      }

      commitBlocks(nextBlocks);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Không thể tải ảnh lên."
      );
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageItems = items.filter((item) => item.type.startsWith("image/"));
    if (imageItems.length === 0) return;

    e.preventDefault();
    const files: File[] = [];
    for (const item of imageItems) {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
    if (files.length > 0) {
      await insertImagesAtCursor(files);
    }
  };

  const handleDropOnBlock = (targetIdx: number) => {
    if (dragIndex === null || dragIndex === targetIdx) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const next = [...blocks];
    const [moved] = next.splice(dragIndex, 1);
    const insertAt = dragIndex < targetIdx ? targetIdx - 1 : targetIdx;
    next.splice(insertAt, 0, moved);
    // Ensure a trailing text block exists for typing
    if (next[next.length - 1]?.type !== "text") {
      next.push({ type: "text", text: "" });
    }
    commitBlocks(next);
    setDragIndex(null);
    setDragOverIndex(null);
  };

  return (
    <div
      onPaste={(e) => void handlePaste(e)}
      className="flex-1 flex flex-col min-h-0 bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden"
    >
      {/* Formatting & Image Toolbar */}
      <div className="px-3 py-2 border-b border-stone-200 bg-stone-50/80 flex items-center flex-wrap gap-1">
        <button
          type="button"
          onClick={() => insertSnippet("\n## ")}
          className="p-1.5 rounded-lg text-stone-600 hover:text-stone-900 hover:bg-white cursor-pointer"
          title="Tiêu đề"
        >
          <Heading2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => insertSnippet("**", "**")}
          className="p-1.5 rounded-lg text-stone-600 hover:text-stone-900 hover:bg-white cursor-pointer"
          title="In đậm"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => insertSnippet("\n- ")}
          className="p-1.5 rounded-lg text-stone-600 hover:text-stone-900 hover:bg-white cursor-pointer"
          title="Danh sách"
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => insertSnippet("\n- [ ] ")}
          className="p-1.5 rounded-lg text-stone-600 hover:text-stone-900 hover:bg-white cursor-pointer"
          title="Checklist"
        >
          <CheckSquare className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => insertSnippet("\n> ")}
          className="p-1.5 rounded-lg text-stone-600 hover:text-stone-900 hover:bg-white cursor-pointer"
          title="Trích dẫn"
        >
          <Quote className="w-4 h-4" />
        </button>

        <div className="h-4 w-px bg-stone-300 mx-1" />

        <button
          type="button"
          disabled={uploadingImage}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-medium cursor-pointer disabled:opacity-60"
          title="Chèn ảnh ngay tại vị trí con trỏ (hoặc Ctrl+V)"
        >
          {uploadingImage ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <ImagePlus className="w-3.5 h-3.5" />
          )}
          <span>
            {uploadingImage ? "Đang tải ảnh..." : "Chèn ảnh / Ctrl+V"}
          </span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void insertImagesAtCursor(e.target.files);
          }}
        />
      </div>

      {uploadError && (
        <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-700">
          {uploadError}
        </div>
      )}

      {/* Inline Blocks (Text + Draggable Images) */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
        {blocks.map((block, idx) => {
          const isDropTarget = dragOverIndex === idx && dragIndex !== idx;

          if (block.type === "text") {
            const lineCount = Math.max(
              idx === blocks.length - 1 ? 5 : 2,
              block.text.split("\n").length
            );
            return (
              <div
                key={`text-${idx}`}
                onDragOver={(e) => {
                  if (dragIndex !== null) {
                    e.preventDefault();
                    setDragOverIndex(idx);
                  }
                }}
                onDrop={() => handleDropOnBlock(idx)}
                className={`rounded-xl transition ${
                  isDropTarget ? "ring-2 ring-amber-400 bg-amber-50/40" : ""
                }`}
              >
                <textarea
                  ref={(el) => {
                    if (el) textareaRefs.current.set(idx, el);
                    else textareaRefs.current.delete(idx);
                  }}
                  value={block.text}
                  rows={lineCount}
                  onFocus={(e) => {
                    activeCursorRef.current = {
                      blockIndex: idx,
                      start: e.currentTarget.selectionStart,
                      end: e.currentTarget.selectionEnd,
                    };
                  }}
                  onSelect={(e) => {
                    activeCursorRef.current = {
                      blockIndex: idx,
                      start: e.currentTarget.selectionStart,
                      end: e.currentTarget.selectionEnd,
                    };
                  }}
                  onChange={(e) => {
                    activeCursorRef.current = {
                      blockIndex: idx,
                      start: e.currentTarget.selectionStart,
                      end: e.currentTarget.selectionEnd,
                    };
                    const nextBlocks = blocks.map((b, i) =>
                      i === idx
                        ? { type: "text" as const, text: e.target.value }
                        : b
                    );
                    commitBlocks(nextBlocks);
                  }}
                  placeholder={
                    idx === 0 && blocks.length === 1
                      ? "Gõ ghi chú bài học tại đây... (Đặt con trỏ ở bất kỳ dòng nào rồi bấm Chèn ảnh hoặc Ctrl+V)"
                      : "Tiếp tục gõ ghi chú..."
                  }
                  className="w-full text-sm sm:text-base text-stone-800 leading-relaxed focus:outline-none resize-none placeholder:text-stone-400 bg-transparent"
                />
              </div>
            );
          }

          return (
            <div
              key={`img-${idx}-${block.url}`}
              draggable
              onDragStart={() => setDragIndex(idx)}
              onDragEnd={() => {
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onDragOver={(e) => {
                if (dragIndex !== null) {
                  e.preventDefault();
                  setDragOverIndex(idx);
                }
              }}
              onDrop={() => handleDropOnBlock(idx)}
              className={`group relative rounded-xl border bg-stone-50 overflow-hidden transition ${
                dragIndex === idx
                  ? "opacity-50 border-amber-400"
                  : isDropTarget
                  ? "border-amber-500 ring-2 ring-amber-400"
                  : "border-stone-200 hover:border-amber-300"
              }`}
            >
              <div className="flex items-center justify-between px-2.5 py-1.5 bg-white border-b border-stone-200 cursor-grab active:cursor-grabbing">
                <div className="flex items-center gap-1.5 text-[11px] text-stone-500">
                  <GripVertical className="w-3.5 h-3.5 text-stone-400" />
                  <span>Kéo để di chuyển ảnh</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = blocks.filter((_, i) => i !== idx);
                    commitBlocks(
                      next.length > 0 ? next : [{ type: "text", text: "" }]
                    );
                  }}
                  className="p-1 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  title="Xoá ảnh"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={block.url}
                alt={block.caption || "Ảnh ghi chú"}
                draggable={false}
                className="w-full max-h-96 object-contain bg-white"
              />

              <div className="px-3 py-1.5 bg-white border-t border-stone-200">
                <input
                  type="text"
                  value={block.caption}
                  onChange={(e) => {
                    const nextBlocks = blocks.map((b, i) =>
                      i === idx && b.type === "image"
                        ? { ...b, caption: e.target.value }
                        : b
                    );
                    commitBlocks(nextBlocks);
                  }}
                  placeholder="Chú thích ảnh..."
                  className="w-full text-xs text-stone-700 focus:outline-none"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
