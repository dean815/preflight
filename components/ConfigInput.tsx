'use client';

import { FILE_SEPARATOR, SAMPLES, samplesToText } from '@/lib/samples';
import { WINDOWS, type ContextWindow } from '@/lib/resolve/budget';
import { ALL_VENDORS, VENDORS } from '@/lib/vendors';
import type { Vendor } from '@/lib/types';

interface Props {
  text: string;
  onText: (value: string) => void;
  targetPath: string;
  onTargetPath: (value: string) => void;
  window: ContextWindow;
  onWindow: (value: ContextWindow) => void;
  vendor: Vendor;
  onVendor: (value: Vendor) => void;
  fileCount: number;
}

const label = 'font-mono text-[0.68rem] uppercase tracking-[0.1em] text-ink-3';
const field =
  'w-full rounded border border-rule bg-paper px-2 py-1.5 font-mono text-xs text-ink ' +
  'focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1';

export function ConfigInput({
  text,
  onText,
  targetPath,
  onTargetPath,
  window,
  onWindow,
  vendor,
  onVendor,
  fileCount,
}: Props) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className={label}>Read this repo as</p>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Agent">
          {ALL_VENDORS.map((v) => {
            const active = v === vendor;
            return (
              <button
                key={v}
                type="button"
                aria-pressed={active}
                onClick={() => onVendor(v)}
                className={`rounded border px-2.5 py-1 font-mono text-[0.7rem] focus-visible:outline-2 focus-visible:outline-accent ${
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-rule bg-paper text-ink-2 hover:border-accent hover:text-accent'
                }`}
              >
                {VENDORS[v].label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-ink-3">
          The same repository loads differently for each. Switch to Claude Code on a repo
          with only an <code className="font-mono">AGENTS.md</code> and watch it go empty.
        </p>
      </div>

      <div>
        <p className={label}>Start from a sample</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => onText(samplesToText(sample.files))}
              className="rounded border border-rule bg-paper px-2.5 py-1.5 text-left font-mono text-[0.7rem] text-ink-2 hover:border-accent hover:bg-accent-soft hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="block font-semibold">{sample.label}</span>
              <span className="block text-[0.64rem] text-ink-3">{sample.blurb}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <label htmlFor="config" className={label}>
          Repository ({fileCount} {fileCount === 1 ? 'file' : 'files'})
        </label>
        <p className="mt-1 mb-2 text-xs text-ink-3">
          One textarea, many files. A line of{' '}
          <code className="font-mono text-ink-2">{FILE_SEPARATOR} path {FILE_SEPARATOR}</code>{' '}
          starts a new file — nesting matters, so a single blob would not do.
        </p>
        <textarea
          id="config"
          value={text}
          onChange={(e) => onText(e.target.value)}
          spellCheck={false}
          rows={18}
          className={`${field} resize-y leading-relaxed`}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="target" className={label}>
            If the agent edits…
          </label>
          <input
            id="target"
            type="text"
            value={targetPath}
            onChange={(e) => onTargetPath(e.target.value)}
            placeholder="leave blank for the whole repo"
            className={`${field} mt-2`}
          />
        </div>
        <div>
          <label htmlFor="window" className={label}>
            Context window
          </label>
          <select
            id="window"
            value={window.label}
            onChange={(e) =>
              onWindow(WINDOWS.find((w) => w.label === e.target.value) ?? window)
            }
            className={`${field} mt-2`}
          >
            {WINDOWS.map((w) => (
              <option key={w.label} value={w.label}>
                {w.label} ({w.tokens.toLocaleString()} tokens)
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
