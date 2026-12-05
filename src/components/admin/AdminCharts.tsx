import { useMemo, useState } from 'react';
import type { BookRecord, LoanRecord } from '../../types/library';
import { addDaysToIso, formatReadableDate, toIsoDate } from '../../lib/libraryUtils';

interface AdminChartsProps {
  books: BookRecord[];
  loans: LoanRecord[];
}

export function AdminCharts({ books, loans }: AdminChartsProps) {
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  // Build 7-day circulation vs return activity
  const timeline = useMemo(() => {
    const today = toIsoDate();
    const days: Array<{ iso: string; label: string; issued: number; returned: number }> = [];
    for (let offset = -6; offset <= 0; offset += 1) {
      const iso = addDaysToIso(today, offset);
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      const label = dt.toLocaleDateString('en-US', { weekday: 'short' });
      const issued = loans.filter((l) => l.issuedDate === iso).length;
      const returned = loans.filter((l) => l.returnedDate === iso).length;
      days.push({ iso, label, issued, returned });
    }
    return days;
  }, [loans]);

  const maxBar = Math.max(
    4,
    ...timeline.map((d) => Math.max(d.issued, d.returned))
  );

  // Collection totals & categories
  const collectionStats = useMemo(() => {
    const totalCopies = books.reduce((sum, b) => sum + b.totalQuantity, 0);
    const availableCopies = books.reduce((sum, b) => sum + b.availableQuantity, 0);
    const issuedCopies = books.reduce((sum, b) => sum + b.issuedQuantity, 0);

    const catMap = new Map<string, { total: number; issued: number }>();
    for (const b of books) {
      const prev = catMap.get(b.category) || { total: 0, issued: 0 };
      catMap.set(b.category, {
        total: prev.total + b.totalQuantity,
        issued: prev.issued + b.issuedQuantity,
      });
    }
    const categories = Array.from(catMap.entries())
      .map(([name, counts]) => ({ name, ...counts }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    const availPct = totalCopies > 0 ? Math.round((availableCopies / totalCopies) * 100) : 100;

    return { totalCopies, availableCopies, issuedCopies, availPct, categories };
  }, [books]);

  const activeDay = timeline.find((d) => d.iso === hoveredDay) || timeline[timeline.length - 1];

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const availStroke = (collectionStats.availPct / 100) * circumference;

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      {/* 7-Day Circulation Chart */}
      <div className="lg:col-span-7 bg-white border border-[#E3DDD0] rounded-xl p-6 flex flex-col justify-between">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
          <div>
            <h3 className="text-base font-semibold text-[#132238]">
              Weekly Circulation Activity
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Daily book issues vs. returns over the past 7 days
            </p>
          </div>
          <div className="flex items-center gap-5 text-xs text-[#475569]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#132238]" />
              Issued
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#6E8F76]" />
              Returned
            </span>
          </div>
        </div>

        <div className="relative">
          <div className="grid grid-cols-7 gap-3 items-end h-44 pt-4 border-b border-[#E3DDD0]">
            {timeline.map((day) => {
              const issuedH = Math.round((day.issued / maxBar) * 100);
              const returnedH = Math.round((day.returned / maxBar) * 100);
              const isSelected = activeDay?.iso === day.iso;
              return (
                <button
                  key={day.iso}
                  type="button"
                  onMouseEnter={() => setHoveredDay(day.iso)}
                  onFocus={() => setHoveredDay(day.iso)}
                  onClick={() => setHoveredDay(day.iso)}
                  className={`group flex flex-col items-center justify-end h-full pb-2 rounded-t-lg transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#F8F5EE]' : 'hover:bg-[#F8F5EE]/60'
                  }`}
                >
                  <div className="flex items-end gap-1.5 h-32 w-full justify-center px-1">
                    <div
                      className="w-3.5 sm:w-4 rounded-t bg-[#132238] transition-transform duration-200"
                      style={{ height: `${Math.max(4, issuedH)}%` }}
                      title={`${day.issued} issued`}
                    />
                    <div
                      className="w-3.5 sm:w-4 rounded-t bg-[#6E8F76] transition-transform duration-200"
                      style={{ height: `${Math.max(4, returnedH)}%` }}
                      title={`${day.returned} returned`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-7 gap-3 pt-2">
            {timeline.map((day) => (
              <span
                key={day.iso}
                className={`text-center text-xs font-mono-num ${
                  activeDay?.iso === day.iso ? 'text-[#132238] font-semibold' : 'text-[#64748B]'
                }`}
              >
                {day.label}
              </span>
            ))}
          </div>
        </div>

        {activeDay && (
          <div className="mt-4 pt-3 border-t border-[#F1ECE1] flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
            <span>{formatReadableDate(activeDay.iso)}</span>
            <div className="flex items-center gap-4 font-mono-num">
              <span>{activeDay.issued} issued</span>
              <span aria-hidden="true">·</span>
              <span>{activeDay.returned} returned</span>
            </div>
          </div>
        )}
      </div>

      {/* Collection Utilization & Categories */}
      <div className="lg:col-span-5 bg-white border border-[#E3DDD0] rounded-xl p-6 flex flex-col justify-between">
        <div>
          <h3 className="text-base font-semibold text-[#132238]">
            Inventory &amp; Shelf Ratio
          </h3>
          <p className="text-xs text-[#64748B] mt-0.5">
            Live availability across catalog subjects
          </p>
        </div>

        <div className="my-5 flex items-center gap-6">
          <div className="relative w-28 h-28 shrink-0">
            <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90">
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke="#132238"
                strokeWidth="12"
              />
              <circle
                cx="56"
                cy="56"
                r={radius}
                fill="none"
                stroke="#6E8F76"
                strokeWidth="12"
                strokeDasharray={`${availStroke} ${circumference}`}
                strokeLinecap="butt"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-bold text-[#132238] font-mono-num">
                {collectionStats.availPct}%
              </span>
              <span className="text-[10px] text-[#64748B]">On shelf</span>
            </div>
          </div>

          <div className="space-y-2 text-xs flex-1">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-[#475569]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#6E8F76]" />
                Available
              </span>
              <span className="font-semibold text-[#132238] font-mono-num">
                {collectionStats.availableCopies}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 text-[#475569]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#132238]" />
                Issued out
              </span>
              <span className="font-semibold text-[#132238] font-mono-num">
                {collectionStats.issuedCopies}
              </span>
            </div>
            <div className="pt-1.5 border-t border-[#F1ECE1] flex items-center justify-between">
              <span className="text-[#64748B]">Total copies</span>
              <span className="font-semibold text-[#132238] font-mono-num">
                {collectionStats.totalCopies}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          {collectionStats.categories.length === 0 ? (
            <p className="text-xs text-[#64748B]">No books cataloged yet.</p>
          ) : (
            collectionStats.categories.map((cat) => {
              const pct =
                collectionStats.totalCopies > 0
                  ? Math.max(6, Math.round((cat.total / collectionStats.totalCopies) * 100))
                  : 0;
              return (
                <div key={cat.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#132238] font-medium truncate pr-2">{cat.name}</span>
                    <span className="text-[#64748B] font-mono-num shrink-0">
                      {cat.total - cat.issued}/{cat.total} avail
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#F1ECE1] overflow-hidden">
                    <div
                      className="h-full bg-[#6E8F76] rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
