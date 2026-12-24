import React from 'react';
import {
  Activity,
  BarChart3,
  Camera,
  FileCheck2,
  SlidersHorizontal,
  Watch,
} from 'lucide-react';

export type PageId =
  | 'dashboard'
  | 'scan'
  | 'processing'
  | 'benchmark'
  | 'results'
  | 'smartwatch';

interface NavigationShellProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  isScanning: boolean;
  children: React.ReactNode;
}

const DESKTOP_NAV_LINKS: { id: PageId; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'processing', label: 'Signal DSP' },
  { id: 'benchmark', label: 'Benchmark' },
  { id: 'results', label: 'Results' },
  { id: 'smartwatch', label: 'Watch Log' },
];

const MOBILE_TABS: { id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Home', icon: Activity },
  { id: 'scan', label: 'Scan', icon: Camera },
  { id: 'processing', label: 'DSP', icon: SlidersHorizontal },
  { id: 'benchmark', label: 'Bench', icon: BarChart3 },
  { id: 'results', label: 'Results', icon: FileCheck2 },
  { id: 'smartwatch', label: 'Watch', icon: Watch },
];

export function RhythmLensMark({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="4"
        stroke="currentColor"
        strokeWidth="1.5"
        className="text-slate-600"
      />
      <path
        d="M4.5 13.5H7.5L9.5 7.5L12.5 16.5L15 10.5L16.8 13.5H19.5"
        stroke="#22D3EE"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 17.5C8 15.2 11 19.2 14 16.8C16.2 15 18 16.2 19 17.2"
        stroke="#A78BFA"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
    </svg>
  );
}

export const NavigationShell: React.FC<NavigationShellProps> = ({
  activePage,
  onNavigate,
  isScanning,
  children,
}) => {
  return (
    <div className="min-h-dvh bg-[#060911] text-slate-100 flex flex-col">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#060911]/95 backdrop-blur-sm border-b border-slate-800/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center gap-2.5 text-base font-semibold tracking-tight text-slate-50 hover:text-cyan-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded"
          >
            <RhythmLensMark className="w-5 h-5 shrink-0" />
            <span>RhythmLens</span>
          </button>

          {/* Zone 2: 5 concise single-line text navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {DESKTOP_NAV_LINKS.map((item) => {
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded ${
                    active
                      ? 'text-cyan-300'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 -bottom-[17px] h-[2px] bg-cyan-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('scan')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                isScanning
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-500/50 hover:bg-rose-500/30'
                  : activePage === 'scan'
                  ? 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
              }`}
            >
              {isScanning ? 'Live Scan Active' : 'Live Scan'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Stage */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-24 md:pb-12">
        {children}
      </main>

      {/* Quiet Research Footer (Desktop) */}
      <footer className="hidden md:block border-t border-slate-800/80 bg-[#060911]">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span>RhythmLens</span>
            <span aria-hidden="true">·</span>
            <span>Local Browser DSP</span>
            <span aria-hidden="true">·</span>
            <span>Camera frames stay in transient browser memory</span>
          </div>
          <div>
            Educational wellness &amp; signal-processing prototype — not a medical diagnostic device.
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar (56px height, strictly <= 15% mobile viewport cap) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-[#080C16]/95 backdrop-blur-sm border-t border-slate-800 grid grid-cols-6"
      >
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activePage === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors whitespace-nowrap focus-visible:outline-none ${
                active ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
