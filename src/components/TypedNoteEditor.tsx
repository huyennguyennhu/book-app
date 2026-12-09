"use client";

import React, { useRef, useState } from "react";
import {
  Bold,
  CheckSquare,
  Heading2,
  ImagePlus,
  List,
  Loader2,
  Quote,
  Trash2,
} from "lucide-react";
import type { NoteImageItem, StudyNote } from "@/types/note";
import { generateId } from "@/lib/storage";
import { uploadNoteImage } from "@/lib/noteStorage";

interface TypedNoteEditorProps {
  note: StudyNote;
  onChange: (updated: StudyNote) => void;
}

export default function TypedNoteEditor({
  note,
  onChange,
}: TypedNoteEditorProps) {
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const insertSnippet = (prefix: string, suffix = "") => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = note.content.slice(start, end);
    const next =
      note.content.slice(0, start) +
      prefix +
      selected +
      suffix +
      note.content.slice(end);
    onChange({ ...note, content: next });
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + prefix.length + selected.length + suffix.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const handleImageFiles = async (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) =>
      f.type.startsWith("image/")
    );
    if (imageFiles.length === 0) return;

    try {
      setUploadingImage(true);
      setUploadError(null);
      const added: NoteImageItem[] = [];
      for (const file of imageFiles) {
        const url = await uploadNoteImage(file, note.id);
        added.push({ id: generateId(), url, caption: "" });
      }
      onChange({
        ...note,
        images: [...note.images, ...added],
      });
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
      await handleImageFiles(files);
    }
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
          title="Tải ảnh hoặc Ctrl+V dán ảnh trực tiếp"
        >
          {uploadingImage ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <ImagePlus className="w-3.5 h-3.5" />
          )}
          <span>{uploadingImage ? "Đang tải ảnh..." : "Chèn ảnh / Ctrl+V"}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void handleImageFiles(e.target.files);
          }}
        />
      </div>

      {uploadError && (
        <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-700">
          {uploadError}
        </div>
      )}

      {/* Editor Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
        <textarea
          ref={textareaRef}
          value={note.content}
          onChange={(e) => onChange({ ...note, content: e.target.value })}
          placeholder="Gõ ghi chú bài học của bạn tại đây... (Bạn có thể bấm Ctrl+V để dán ảnh trực tiếp từ clipboard)"
          className="w-full min-h-[260px] text-sm sm:text-base text-stone-800 leading-relaxed focus:outline-none resize-none placeholder:text-stone-400"
        />

        {/* Uploaded / Pasted Images */}
        {note.images.length > 0 && (
          <div className="pt-4 border-t border-stone-200 space-y-3">
            <p className="text-xs font-semibold text-stone-600 uppercase tracking-wide">
              Hình ảnh đính kèm ({note.images.length})
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {note.images.map((img) => (
                <div
                  key={img.id}
                  className="group relative rounded-xl border border-stone-200 bg-stone-50 overflow-hidden"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt={img.caption || "Ảnh ghi chú"}
                    className="w-full max-h-72 object-contain bg-white"
                  />
                  <div className="p-2 flex items-center gap-2 border-t border-stone-200 bg-white">
                    <input
                      type="text"
                      value={img.caption ?? ""}
                      onChange={(e) =>
                        onChange({
                          ...note,
                          images: note.images.map((item) =>
                            item.id === img.id
                              ? { ...item, caption: e.target.value }
                              : item
                          ),
                        })
                      }
                      placeholder="Chú thích ảnh..."
                      className="flex-1 text-xs text-stone-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...note,
                          images: note.images.filter(
                            (item) => item.id !== img.id
                          ),
                        })
                      }
                      className="p-1 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Xoá ảnh"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
