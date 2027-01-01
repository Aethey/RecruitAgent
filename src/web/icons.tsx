// One small stroke set, drawn on a 20 × 20 grid.
const PATHS = {
  today: "M4 5.5h12v11H4zM4 9h12M7 3.5v3.5M13 3.5v3.5M8 12.8l1.6 1.6 2.9-3",
  applications: "M3.5 6.5h13v10h-13zM7.5 6.5v-3h5v3M3.5 11h13",
  practice: "M10 3a2.2 2.2 0 0 1 2.2 2.2v4.6a2.2 2.2 0 0 1-4.4 0V5.200A2.200 2.200 0 0 1 10 3zM5 9.500a5 5 0 0 0 10 0M10 14.500V17.500M7.500 17.500h5",
  answers: "M4.500 3.500h9a2 2 0 0 1 2 2v11h-9a2 2 0 0 1-2-2zM4.500 14.500a2 2 0 0 1 2-2h9M7.500 7h5",
  me: "M10 10a3.200 3.200 0 1 0 0-6.400A3.200 3.200 0 0 0 10 10zM3.800 17c.6-3 3-4.500 6.200-4.500s5.600 1.500 6.200 4.500",
  paste: "M7 4.500H4.500v12h11v-12H13M7 3h6v3H7zM10 9v5M7.500 11.500h5",
  copy: "M7 7h9.500v9.500H7zM13 7V3.500H3.500V13H7",
  play: "M6.500 4.500v11l9-5.500z",
  stop: "M5.500 5.500h9v9h-9z",
  speaker: "M3.500 8v4H6l4 3.500v-11L6 8zM13 7.500a3.500 3.500 0 0 1 0 5M15.300 5.200a6.800 6.800 0 0 1 0 9.600",
  muted: "M3.500 8v4H6l4 3.500v-11L6 8zM13 8l4 4M17 8l-4 4",
  external: "M8 4.500H4.500v11h11V12M11 3.500h5.500V9M16.500 3.500 9.500 10.500",
  alert: "M10 3.500 17.500 16.500h-15zM10 8.500v3.800M10 14.300v.2",
  check: "M4 10.500l4 4 8-9",
  chevron: "M8 5l5 5-5 5",
  back: "M12 5l-5 5 5 5",
  close: "M5 5l10 10M15 5 5 15",
  plus: "M10 4v12M4 10h12",
  calendar: "M4 5.500h12v11H4zM4 9h12M7 3.500v3.500M13 3.500v3.500",
  keyboard: "M2.500 5.500h15v9h-15zM5.500 8.500h.1M8.500 8.500h.1M11.500 8.500h.1M14.500 8.500h.1M6.500 11.500h7",
  strong: "M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12z",
  partial: "M10 4.200 16.500 15.500h-13z",
  gap: "M5 5l10 10M15 5 5 15",
  unknown: "M7 7.500a3 3 0 1 1 4.300 2.700c-.9.500-1.300 1-1.300 2M10 15v.2",
  theme: "M10 3.500a6.500 6.500 0 1 0 0 13zM10 3.500a6.500 6.500 0 0 1 0 13",
} as const;
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg class="icon" width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
