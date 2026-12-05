import { ArrowRight, BellRing, BookOpen, GraduationCap, ShieldCheck } from 'lucide-react';
import type { PortalMode } from '../types/library';

interface PortalLandingProps {
  onSelectPortal: (portal: PortalMode) => void;
  userEmail?: string | null;
  isAdmin: boolean;
}

export function PortalLanding({ onSelectPortal, userEmail, isAdmin }: PortalLandingProps) {
  return (
    <div className="min-h-screen bg-[#F8F5EE] text-[#132238] flex flex-col">
      {/* Top Bar Contract: 3 zones */}
      <header className="w-full border-b border-[#E3DDD0] bg-[#FFFFFF]/90 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              onSelectPortal('landing');
            }}
            className="text-xl font-bold tracking-tight text-[#132238] whitespace-nowrap shrink-0 font-display"
          >
            Smart Library
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#475569]">
            <a href="#portals" className="hover:text-[#132238] transition-colors whitespace-nowrap shrink-0">
              Portals
            </a>
            <a href="#capabilities" className="hover:text-[#132238] transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <button
              type="button"
              onClick={() => onSelectPortal('student')}
              className="hover:text-[#132238] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Student Portal
            </button>
            <button
              type="button"
              onClick={() => onSelectPortal('admin')}
              className="hover:text-[#132238] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Admin Console
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onSelectPortal(isAdmin ? 'admin' : 'student')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#132238] rounded-lg hover:bg-[#1E3A5F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {userEmail ? (isAdmin ? 'Open Admin Console' : 'Open Student Portal') : 'Portal Sign In'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Hero */}
      <main id="top" className="flex-1">
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <p className="text-xs font-medium tracking-wide text-[#3D6347] mb-3">
                  College Circulation · Inventory · Automated Due Reminders
                </p>
                <h1 className="text-4xl lg:text-[3.15rem] font-bold tracking-tight text-[#132238] leading-[1.1] [text-wrap:balance]">
                  Calm, precise library operations with automatic due-date reminders.
                </h1>
                <p className="mt-5 text-base text-[#475569] leading-relaxed max-w-xl">
                  Manage campus book collections, bulk-import student library ID cards from CSV or
                  Excel, track issues and returns in real time, and notify students automatically
                  before books become overdue.
                </p>
              </div>

              <div id="portals" className="mt-10 grid sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => onSelectPortal('admin')}
                  className="group text-left bg-white border border-[#E3DDD0] rounded-xl p-5 hover:border-[#132238] transition-colors cursor-pointer flex flex-col justify-between min-h-[156px]"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-lg bg-[#132238] text-white flex items-center justify-center">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#64748B] group-hover:translate-x-0.5 group-hover:text-[#132238] transition-transform" />
                  </div>
                  <div className="mt-5">
                    <h2 className="text-base font-semibold text-[#132238]">
                      Admin / Manager Portal
                    </h2>
                    <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                      Catalog books, import student IDs, issue &amp; return copies, and dispatch
                      reminders.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectPortal('student')}
                  className="group text-left bg-white border border-[#E3DDD0] rounded-xl p-5 hover:border-[#3D6347] transition-colors cursor-pointer flex flex-col justify-between min-h-[156px]"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-lg bg-[#EAF1EC] text-[#3D6347] flex items-center justify-center">
                      <GraduationCap className="w-5 h-5" />
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#64748B] group-hover:translate-x-0.5 group-hover:text-[#3D6347] transition-transform" />
                  </div>
                  <div className="mt-5">
                    <h2 className="text-base font-semibold text-[#132238]">
                      Student Portal
                    </h2>
                    <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                      View borrowed books, return countdowns, browse availability, and read
                      notices.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-72 sm:h-96 lg:h-full min-h-[360px] rounded-2xl overflow-hidden border border-[#E3DDD0] bg-[#132238]">
                <img
                  src="/src/assets/images/library_reading_room_1796479959367.jpg"
                  alt="Sunlit university library reading room with oak tables and navy bookshelves"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#132238]/80 via-[#132238]/20 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-6 text-white">
                  <p className="text-xs text-[#D5E3D8] font-medium">
                    University Central Library · Academic Circulation Desk
                  </p>
                  <p className="text-lg font-semibold mt-1 text-[#F8F5EE]">
                    Real-time inventory tracking paired with proactive student return alerts.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Strip */}
        <section id="capabilities" className="border-t border-[#E3DDD0] bg-white">
          <div className="max-w-7xl mx-auto px-6 py-12 grid md:grid-cols-3 gap-8">
            <div>
              <div className="w-9 h-9 rounded-lg bg-[#F1ECE1] text-[#132238] flex items-center justify-center mb-3">
                <BookOpen className="w-4 h-4" />
              </div>
              <h3 className="text-base font-semibold text-[#132238]">
                Catalog &amp; Cover Management
              </h3>
              <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
                Track ISBNs, shelf call numbers, uploaded cover artwork, and live available vs.
                issued quantities across departments.
              </p>
            </div>

            <div>
              <div className="w-9 h-9 rounded-lg bg-[#EAF1EC] text-[#3D6347] flex items-center justify-center mb-3">
                <GraduationCap className="w-4 h-4" />
              </div>
              <h3 className="text-base font-semibold text-[#132238]">
                CSV &amp; Excel ID Card Import
              </h3>
              <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
                Import hundreds of student library ID numbers, emails, and phone contacts directly
                from registrar spreadsheets with duplicate protection.
              </p>
            </div>

            <div>
              <div className="w-9 h-9 rounded-lg bg-[#FBF3E4] text-[#9A5B13] flex items-center justify-center mb-3">
                <BellRing className="w-4 h-4" />
              </div>
              <h3 className="text-base font-semibold text-[#132238]">
                Automatic Reminder Engine
              </h3>
              <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
                Automatically detects loans approaching their due date (3-day, 1-day, due today,
                and overdue) and logs dispatchable reminders.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E3DDD0] bg-[#F8F5EE]">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B]">
          <span>Smart Library Management &amp; Automatic Reminder System</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => onSelectPortal('admin')}
              className="hover:text-[#132238] transition-colors cursor-pointer"
            >
              Admin Portal
            </button>
            <button
              type="button"
              onClick={() => onSelectPortal('student')}
              className="hover:text-[#132238] transition-colors cursor-pointer"
            >
              Student Portal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
