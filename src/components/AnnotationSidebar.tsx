"use client";

import React, { useState } from "react";
import {
  Bookmark as BookmarkIcon,
  Highlighter,
  MapPin,
  Trash2,
  Check,
  Edit3,
  X,
} from "lucide-react";
import type {
  Bookmark,
  Highlight,
  HighlightColor,
  NoteColor,
  PageNote,
} from "@/types/book";

export type SidebarTab = "bookmarks" | "highlights" | "notes";

interface AnnotationSidebarProps {
  activeTab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  currentPage: number;
  activeHighlightId?: string | null;
  bookmarks: Bookmark[];
  highlights: Highlight[];
  pageNotes: PageNote[];
  onGoToPage: (page: number) => void;
  onSelectHighlight?: (hl: Highlight) => void;
  onSaveBookmark: (bm: Bookmark) => Promise<void>;
  onDeleteBookmark: (id: string) => Promise<void>;
  onSaveHighlight: (hl: Highlight) => Promise<void>;
  onDeleteHighlight: (id: string) => Promise<void>;
  onSavePageNote: (note: PageNote) => Promise<void>;
  onDeletePageNote: (id: string) => Promise<void>;
  onCloseMobile?: () => void;
}

const NOTE_COLOR_CLASSES: Record<NoteColor, string> = {
  amber: "border-amber-300 bg-amber-50/70",
  sky: "border-sky-300 bg-sky-50/70",
  emerald: "border-emerald-300 bg-emerald-50/70",
  rose: "border-rose-300 bg-rose-50/70",
};

const HIGHLIGHT_DOT_CLASSES: Record<HighlightColor, string> = {
  yellow: "bg-yellow-400",
  green: "bg-emerald-400",
  blue: "bg-sky-400",
  pink: "bg-pink-400",
  purple: "bg-purple-400",
};

export default function AnnotationSidebar({
  activeTab,
  onTabChange,
  currentPage,
  activeHighlightId,
  bookmarks,
  highlights,
  pageNotes,
  onGoToPage,
  onSelectHighlight,
  onSaveBookmark,
  onDeleteBookmark,
  onSaveHighlight,
  onDeleteHighlight,
  onSavePageNote,
  onDeletePageNote,
  onCloseMobile,
}: AnnotationSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftText, setDraftText] = useState("");

  const startEdit = (id: string, title: string, text: string) => {
    setEditingId(id);
    setDraftTitle(title);
    setDraftText(text);
  };

  return (
    <aside className="fixed inset-y-0 right-0 z-40 w-[88vw] max-w-sm lg:static lg:z-auto lg:w-88 xl:w-96 border-l border-stone-200 bg-white flex flex-col h-full shrink-0 shadow-2xl lg:shadow-none">
      {/* Mobile Drawer Header */}
      <div className="flex lg:hidden items-center justify-between px-3 py-2 border-b border-stone-200 bg-stone-50">
        <span className="text-xs font-semibold text-stone-800">
          Ghi chú &amp; Đánh dấu
        </span>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 cursor-pointer"
            title="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-stone-200 bg-stone-50/80 p-1 gap-1">
        <button
          type="button"
          onClick={() => onTabChange("bookmarks")}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition cursor-pointer ${
            activeTab === "bookmarks"
              ? "bg-white text-amber-800 shadow-xs border border-stone-200"
              : "text-stone-600 hover:text-stone-900"
          }`}
        >
          <BookmarkIcon className="w-3.5 h-3.5" />
          <span>Đánh dấu ({bookmarks.length})</span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange("highlights")}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition cursor-pointer ${
            activeTab === "highlights"
              ? "bg-white text-amber-800 shadow-xs border border-stone-200"
              : "text-stone-600 hover:text-stone-900"
          }`}
        >
          <Highlighter className="w-3.5 h-3.5" />
          <span>Highlight ({highlights.length})</span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange("notes")}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition cursor-pointer ${
            activeTab === "notes"
              ? "bg-white text-amber-800 shadow-xs border border-stone-200"
              : "text-stone-600 hover:text-stone-900"
          }`}
        >
          <MapPin className="w-3.5 h-3.5" />
          <span>Ghim ({pageNotes.length})</span>
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {activeTab === "bookmarks" && (
          <>
            {bookmarks.length === 0 ? (
              <div className="text-center py-12 px-4 text-xs text-stone-500">
                Chưa có thẻ đánh dấu nào. Bấm nút{" "}
                <strong className="text-stone-700">Đánh dấu trang</strong> trên
                thanh công cụ để gắn thẻ kèm ghi chú.
              </div>
            ) : (
              bookmarks.map((bm) => {
                const isEditing = editingId === bm.id;
                const isCurrent = bm.pageNumber === currentPage;
                return (
                  <div
                    key={bm.id}
                    className={`rounded-xl border p-3 transition ${
                      NOTE_COLOR_CLASSES[bm.color] || NOTE_COLOR_CLASSES.amber
                    } ${isCurrent ? "ring-2 ring-amber-500/50" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <button
                        type="button"
                        onClick={() => onGoToPage(bm.pageNumber)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/90 border border-stone-200 text-xs font-semibold text-stone-800 hover:border-amber-500 cursor-pointer"
                      >
                        <BookmarkIcon className="w-3 h-3 text-amber-700" />
                        Trang {bm.pageNumber}
                      </button>

                      <div className="flex items-center gap-1">
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() =>
                              startEdit(bm.id, bm.title, bm.note)
                            }
                            className="p-1 rounded-md text-stone-500 hover:text-stone-900 hover:bg-white/70 cursor-pointer"
                            title="Sửa ghi chú thẻ"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onDeleteBookmark(bm.id)}
                          className="p-1 rounded-md text-stone-500 hover:text-rose-600 hover:bg-white/70 cursor-pointer"
                          title="Xoá thẻ đánh dấu"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          placeholder="Tiêu đề thẻ..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <textarea
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          placeholder="Ghi chú trên thẻ đánh dấu..."
                          rows={3}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 py-1 rounded-lg text-xs text-stone-600 hover:bg-white/70 cursor-pointer"
                          >
                            Huỷ
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await onSaveBookmark({
                                ...bm,
                                title: draftTitle.trim(),
                                note: draftText.trim(),
                              });
                              setEditingId(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-700 text-white text-xs font-medium hover:bg-amber-800 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Lưu
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={() => startEdit(bm.id, bm.title, bm.note)}
                        className="cursor-pointer space-y-1"
                      >
                        {bm.title && (
                          <p className="text-xs font-semibold text-stone-900">
                            {bm.title}
                          </p>
                        )}
                        <p className="text-xs text-stone-700 whitespace-pre-wrap leading-relaxed">
                          {bm.note || (
                            <span className="italic text-stone-400">
                              Bấm để thêm ghi chú cho thẻ này...
                            </span>
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}

        {activeTab === "highlights" && (
          <>
            {highlights.length === 0 ? (
              <div className="text-center py-12 px-4 text-xs text-stone-500">
                Chưa có cụm từ highlight nào. Hãy bật chế độ{" "}
                <strong className="text-stone-700">Chọn chữ</strong> rồi bôi đen
                đoạn văn trên trang sách để highlight và viết giải thích.
              </div>
            ) : (
              highlights.map((hl) => {
                const isEditing = editingId === hl.id;
                const isCurrent = hl.pageNumber === currentPage;
                const isActive = activeHighlightId === hl.id;
                return (
                  <div
                    key={hl.id}
                    onClick={() => {
                      if (!isEditing) {
                        if (onSelectHighlight) {
                          onSelectHighlight(hl);
                        } else {
                          onGoToPage(hl.pageNumber);
                        }
                      }
                    }}
                    className={`rounded-xl border p-3 space-y-2 transition cursor-pointer ${
                      isActive
                        ? "border-amber-500 bg-amber-50/70 ring-2 ring-amber-400 shadow-sm"
                        : isCurrent
                        ? "border-stone-200 bg-stone-50/70 ring-2 ring-amber-500/30 hover:border-amber-300"
                        : "border-stone-200 bg-stone-50/70 hover:border-amber-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onSelectHighlight) onSelectHighlight(hl);
                          else onGoToPage(hl.pageNumber);
                        }}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white border border-stone-200 text-xs font-semibold text-stone-800 hover:border-amber-500 cursor-pointer"
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            HIGHLIGHT_DOT_CLASSES[hl.color]
                          }`}
                        />
                        Trang {hl.pageNumber}
                      </button>

                      <div className="flex items-center gap-1">
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startEdit(hl.id, "", hl.note);
                            }}
                            className="p-1 rounded-md text-stone-500 hover:text-stone-900 hover:bg-white cursor-pointer"
                            title="Sửa giải thích"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onDeleteHighlight(hl.id);
                          }}
                          className="p-1 rounded-md text-stone-500 hover:text-rose-600 hover:bg-white cursor-pointer"
                          title="Xoá highlight"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <blockquote className="text-xs text-stone-700 italic border-l-2 border-amber-400 pl-2.5 py-0.5 line-clamp-3">
                      &ldquo;{hl.text}&rdquo;
                    </blockquote>

                    {isEditing ? (
                      <div className="space-y-2">
                        <textarea
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          placeholder="Giải thích / ghi chú cho cụm từ này..."
                          rows={3}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 py-1 rounded-lg text-xs text-stone-600 hover:bg-stone-200/60 cursor-pointer"
                          >
                            Huỷ
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await onSaveHighlight({
                                ...hl,
                                note: draftText.trim(),
                              });
                              setEditingId(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-700 text-white text-xs font-medium hover:bg-amber-800 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Lưu
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p
                        onClick={() => startEdit(hl.id, "", hl.note)}
                        className="text-xs text-stone-800 bg-white rounded-lg border border-stone-200/80 p-2 whitespace-pre-wrap cursor-pointer"
                      >
                        {hl.note || (
                          <span className="italic text-stone-400">
                            Bấm để thêm giải thích...
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}

        {activeTab === "notes" && (
          <>
            {pageNotes.length === 0 ? (
              <div className="text-center py-12 px-4 text-xs text-stone-500">
                Chưa có ghi chú đính vị trí nào. Bật chế độ{" "}
                <strong className="text-stone-700">Ghim Note</strong> rồi click
                vào bất kỳ vị trí nào trên trang sách để đặt ghim.
              </div>
            ) : (
              pageNotes.map((pn) => {
                const isEditing = editingId === pn.id;
                const isCurrent = pn.pageNumber === currentPage;
                return (
                  <div
                    key={pn.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      NOTE_COLOR_CLASSES[pn.color] || NOTE_COLOR_CLASSES.amber
                    } ${isCurrent ? "ring-2 ring-amber-500/50" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onGoToPage(pn.pageNumber)}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white/90 border border-stone-200 text-xs font-semibold text-stone-800 hover:border-amber-500 cursor-pointer"
                      >
                        <MapPin className="w-3 h-3 text-amber-700" />
                        Trang {pn.pageNumber}
                        <span className="text-[10px] font-normal text-stone-500">
                          ({Math.round(pn.x)}%, {Math.round(pn.y)}%)
                        </span>
                      </button>

                      <div className="flex items-center gap-1">
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() =>
                              startEdit(pn.id, pn.title, pn.content)
                            }
                            className="p-1 rounded-md text-stone-500 hover:text-stone-900 hover:bg-white/70 cursor-pointer"
                            title="Sửa ghim note"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onDeletePageNote(pn.id)}
                          className="p-1 rounded-md text-stone-500 hover:text-rose-600 hover:bg-white/70 cursor-pointer"
                          title="Xoá ghim note"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          placeholder="Tiêu đề ghi chú..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <textarea
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          placeholder="Nội dung ghi chú..."
                          rows={3}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-2.5 py-1 rounded-lg text-xs text-stone-600 hover:bg-white/70 cursor-pointer"
                          >
                            Huỷ
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await onSavePageNote({
                                ...pn,
                                title: draftTitle.trim(),
                                content: draftText.trim(),
                              });
                              setEditingId(null);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-700 text-white text-xs font-medium hover:bg-amber-800 cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            Lưu
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        onClick={() => startEdit(pn.id, pn.title, pn.content)}
                        className="cursor-pointer space-y-1"
                      >
                        {pn.title && (
                          <p className="text-xs font-semibold text-stone-900">
                            {pn.title}
                          </p>
                        )}
                        <p className="text-xs text-stone-700 whitespace-pre-wrap leading-relaxed">
                          {pn.content || (
                            <span className="italic text-stone-400">
                              Bấm để viết ghi chú...
                            </span>
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}
      </div>
    </aside>
  );
}
