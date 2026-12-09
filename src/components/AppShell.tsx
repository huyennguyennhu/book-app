"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, NotebookPen } from "lucide-react";

const NAV_ITEMS = [
  {
    href: "/",
    label: "Tủ sách",
    description: "Đọc PDF & Highlight",
    icon: BookOpen,
  },
  {
    href: "/notes",
    label: "Sổ tay",
    description: "Gõ phím & Vẽ iPad",
    icon: NotebookPen,
  },
];

export default function AppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#faf8f5]">
      {/* Desktop / Tablet Left Sidebar */}
      <aside className="hidden md:flex md:w-20 lg:w-56 flex-col border-r border-stone-200 bg-white shrink-0 sticky top-0 h-screen z-20">
        <div className="h-16 px-3 lg:px-4 flex items-center gap-2.5 border-b border-stone-200">
          <div className="w-9 h-9 rounded-xl bg-amber-700 text-white flex items-center justify-center shadow-xs shrink-0 mx-auto lg:mx-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="hidden lg:block min-w-0">
            <p className="font-semibold text-sm text-stone-900 truncate">
              XBook Studio
            </p>
            <p className="text-[11px] text-stone-500 truncate">
              Đọc sách &amp; Ghi chép
            </p>
          </div>
        </div>

        <nav className="flex-1 p-2.5 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition ${
                  isActive
                    ? "bg-amber-50 text-amber-900 border border-amber-200/80 shadow-2xs"
                    : "text-stone-600 hover:bg-stone-100 hover:text-stone-900 border border-transparent"
                }`}
                title={item.label}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 mx-auto lg:mx-0 ${
                    isActive ? "text-amber-700" : ""
                  }`}
                />
                <div className="hidden lg:block min-w-0">
                  <p className="text-sm font-medium leading-tight">
                    {item.label}
                  </p>
                  <p className="text-[11px] text-stone-500 truncate">
                    {item.description}
                  </p>
                </div>
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col pb-16 md:pb-0">
        {children}
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white border-t border-stone-200 grid grid-cols-2 px-2">
        {NAV_ITEMS.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                isActive ? "text-amber-800" : "text-stone-500"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
