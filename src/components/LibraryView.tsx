"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Cloud,
  FileText,
  HardDrive,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import type { Book } from "@/types/book";
import {
  deleteBook,
  getStorageMode,
  listBooks,
  uploadBook,
} from "@/lib/storage";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function detectPdfPageCount(file: File): Promise<number> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const doc = await loadingTask.promise;
  const count = doc.numPages;
  await loadingTask.destroy();
  return count;
}

type BookStatus = "unread" | "reading" | "completed";

function getBookStatus(book: Book): BookStatus {
  if (book.totalPages > 0 && book.currentPage >= book.totalPages) {
    return "completed";
  }
  if (book.currentPage > 1) {
    return "reading";
  }
  return "unread";
}

export default function LibraryView() {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");
  const [statusFilter, setStatusFilter] = useState<"all" | BookStatus>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const statusCounts = useMemo(() => {
    let unread = 0;
    let reading = 0;
    let completed = 0;
    for (const b of books) {
      const s = getBookStatus(b);
      if (s === "unread") unread++;
      else if (s === "reading") reading++;
      else completed++;
    }
    return { all: books.length, unread, reading, completed };
  }, [books]);

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((b) => {
      if (statusFilter !== "all" && getBookStatus(b) !== statusFilter) {
        return false;
      }
      if (q && !b.title.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [books, statusFilter, searchQuery]);

  const loadBooks = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setStorageMode(getStorageMode());
      const data = await listBooks();
      setBooks(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể tải danh sách sách. Vui lòng thử lại."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBooks();
  }, [loadBooks]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (
      file.type !== "application/pdf" &&
      !file.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("Hiện tại hệ thống hỗ trợ định dạng file PDF (.pdf).");
      return;
    }

    try {
      setUploading(true);
      setError(null);
      const totalPages = await detectPdfPageCount(file);
      const defaultTitle = file.name.replace(/\.pdf$/i, "");
      const created = await uploadBook(file, defaultTitle, totalPages);
      setBooks((prev) => [created, ...prev]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Lỗi khi tải sách lên. Vui lòng kiểm tra lại."
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDelete = async (book: Book) => {
    if (
      !window.confirm(
        `Xoá "${book.title}" cùng toàn bộ bookmark, highlight và ghi chú?`
      )
    ) {
      return;
    }
    try {
      await deleteBook(book);
      setBooks((prev) => prev.filter((b) => b.id !== book.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xoá sách.");
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-stone-200 bg-white/80 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-700 text-white flex items-center justify-center shadow-sm shrink-0">
              <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-semibold text-sm sm:text-base text-stone-900 leading-tight truncate">
                Tủ Sách &amp; Ghi Chú
              </h1>
              <p className="hidden sm:block text-xs text-stone-500">
                Đọc PDF · Nhớ trang · Bookmark · Highlight · Ghim Note
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] sm:text-xs font-medium border ${
                storageMode === "supabase"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-stone-100 text-stone-700 border-stone-200"
              }`}
              title={
                storageMode === "supabase"
                  ? "Đang đồng bộ Cloud qua Supabase"
                  : "Đang lưu cục bộ trên trình duyệt (IndexedDB)"
              }
            >
              {storageMode === "supabase" ? (
                <>
                  <Cloud className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline sm:inline">Supabase</span>
                  <span className="hidden sm:inline">Cloud</span>
                </>
              ) : (
                <>
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>Local</span>
                </>
              )}
            </span>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white text-xs sm:text-sm font-medium shadow-sm transition cursor-pointer"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>{uploading ? "Đang tải..." : "Tải PDF"}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
            />
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center justify-between">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-xs font-medium underline ml-4 cursor-pointer"
            >
              Đóng
            </button>
          </div>
        )}

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            void handleFiles(e.dataTransfer.files);
          }}
          onClick={() => !uploading && fileInputRef.current?.click()}
          className={`rounded-2xl border-2 border-dashed p-8 text-center transition cursor-pointer ${
            dragActive
              ? "border-amber-600 bg-amber-50/70"
              : "border-stone-300 bg-white hover:border-amber-500/70 hover:bg-amber-50/30"
          }`}
        >
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center mx-auto mb-3">
            {uploading ? (
              <Loader2 className="w-6 h-6 animate-spin" />
            ) : (
              <Upload className="w-6 h-6" />
            )}
          </div>
          <p className="text-sm font-medium text-stone-800">
            {uploading
              ? "Đang xử lý và lưu sách..."
              : "Kéo thả file PDF vào đây hoặc bấm để chọn sách"}
          </p>
          <p className="text-xs text-stone-500 mt-1">
            Hỗ trợ sách dung lượng lớn (20–50 MB). Tự động lưu tiến độ đọc và
            ghi chú.
          </p>
        </div>

        {/* Book Grid */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-semibold text-stone-900">
              Sách của bạn ({filteredBooks.length})
            </h2>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên sách..."
                  className="w-full sm:w-48 pl-8 pr-3 py-1.5 rounded-xl border border-stone-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {/* Status Filter Pills */}
              <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl overflow-x-auto">
                {(
                  [
                    { id: "all", label: "Tất cả", count: statusCounts.all },
                    { id: "unread", label: "Chưa đọc", count: statusCounts.unread },
                    { id: "reading", label: "Đang đọc", count: statusCounts.reading },
                    {
                      id: "completed",
                      label: "Hoàn thành",
                      count: statusCounts.completed,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                      statusFilter === tab.id
                        ? "bg-white text-amber-800 shadow-2xs"
                        : "text-stone-600 hover:text-stone-900"
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16 text-stone-500 text-sm gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang tải tủ sách...</span>
            </div>
          ) : books.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-12 text-center">
              <FileText className="w-10 h-10 text-stone-300 mx-auto mb-3" />
              <p className="text-stone-700 font-medium">
                Chưa có cuốn sách nào trong tủ
              </p>
              <p className="text-sm text-stone-500 mt-1">
                Hãy tải lên một file PDF ở khung phía trên để bắt đầu đọc và ghi
                chú.
              </p>
            </div>
          ) : filteredBooks.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
              Không có cuốn sách nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredBooks.map((book) => {
                const status = getBookStatus(book);
                const progress =
                  book.totalPages > 0
                    ? Math.min(
                        100,
                        Math.round((book.currentPage / book.totalPages) * 100)
                      )
                    : 0;

                return (
                  <div
                    key={book.id}
                    className="group rounded-2xl border border-stone-200 bg-white p-5 shadow-xs hover:shadow-md transition flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div
                            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                              status === "completed"
                                ? "bg-emerald-50 border-emerald-200/80 text-emerald-700"
                                : "bg-amber-50 border-amber-200/70 text-amber-800"
                            }`}
                          >
                            {status === "completed" ? (
                              <CheckCircle2 className="w-5 h-5" />
                            ) : (
                              <BookOpen className="w-5 h-5" />
                            )}
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                              status === "completed"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : status === "reading"
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-stone-100 text-stone-600 border-stone-200"
                            }`}
                          >
                            {status === "completed"
                              ? "Hoàn thành"
                              : status === "reading"
                              ? "Đang đọc"
                              : "Chưa đọc"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDelete(book)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          title="Xoá sách"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div>
                        <h3 className="font-semibold text-stone-900 line-clamp-2 leading-snug">
                          {book.title}
                        </h3>
                        <p className="text-xs text-stone-500 mt-1">
                          {book.totalPages > 0
                            ? `${book.totalPages} trang`
                            : "PDF"}{" "}
                          · {formatFileSize(book.fileSize)}
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-stone-600 font-medium">
                            {status === "completed"
                              ? `Đã đọc hết ${book.totalPages} trang`
                              : `Đang đọc: Trang ${book.currentPage}${
                                  book.totalPages > 0
                                    ? ` / ${book.totalPages}`
                                    : ""
                                }`}
                          </span>
                          <span
                            className={`font-semibold ${
                              status === "completed"
                                ? "text-emerald-700"
                                : "text-amber-700"
                            }`}
                          >
                            {progress}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              status === "completed"
                                ? "bg-emerald-600"
                                : "bg-amber-600"
                            }`}
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <Link
                      href={`/read/${book.id}`}
                      className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-white text-sm font-medium transition ${
                        status === "completed"
                          ? "bg-emerald-700 hover:bg-emerald-800"
                          : "bg-stone-900 hover:bg-amber-800"
                      }`}
                    >
                      <BookOpen className="w-4 h-4" />
                      <span>
                        {status === "completed"
                          ? "Đọc lại / Xem ghi chú"
                          : book.currentPage > 1
                          ? `Đọc tiếp trang ${book.currentPage}`
                          : "Bắt đầu đọc"}
                      </span>
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
