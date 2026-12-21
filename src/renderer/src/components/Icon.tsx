import type { CSSProperties } from "react";
const agentLogo = new URL("../../../../resources/agent-icon.svg", import.meta.url).href;

const paths = {
  plus: ["M12 5v14M5 12h14"],
  chat: ["M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z"],
  chatPlus: ["M20 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 4", "M16 3v8M12 7h8"],
  dashboard: ["M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z"],
  skills: ["M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z", "M4 6h13M4 17.5A2.5 2.5 0 0 1 6.5 15H20", "M8 9h7M8 12h5"],
  library: ["M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 1 4 17.5z", "M4 5h12M8 9h8M8 13h8M8 17h5"],
  models: ["m12 3 9 5-9 5-9-5 9-5Z", "m3 12 9 5 9-5M3 16l9 5 9-5"],
  logs: ["M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3M8 8h6M8 12h3M8 16h6", "m16 5 2 2 4-4"],
  folder: ["M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"],
  arrow: ["M12 19V5M5 12l7-7 7 7"],
  chevron: ["m9 5 7 7-7 7"],
  down: ["m6 9 6 6 6-6"],
  search: ["M21 21l-5-5", "M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z"],
  clock: ["M12 8v4l3 2", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"],
  code: ["m8 7-5 5 5 5m8-10 5 5-5 5m-3-14-2 18"],
  file: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z", "M14 2v6h6M8 13h8M8 17h5"],
  copy: ["M8 8h11v11H8z", "M5 16H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1"],
  edit: ["M4 20h4L19 9l-4-4L4 16v4Z", "m13.5 6.5 4 4"],
  spark: ["m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z"],
  shield: ["m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3Z", "m8 12 3 3 5-6"],
  check: ["m5 12 4 4L19 6"],
  close: ["m6 6 12 12M6 18 18 6"],
  minimize: ["M5 12h14"],
  maximize: ["M5 5h14v14H5z"],
  restore: ["M8 8h11v11H8z", "M16 8V5H5v11h3"],
  refresh: ["M20 7v5h-5", "M4 17v-5h5", "M5.6 9A7 7 0 0 1 18 6l2 6", "M18.4 15A7 7 0 0 1 6 18l-2-6"],
  back: ["M19 12H5m7-7-7 7 7 7"],
  globe: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18", "M12 3c4 4.5 4 13.5 0 18-4-4.5-4-13.5 0-18Z"],
  more: ["M5 12h.01M12 12h.01M19 12h.01"],
  stop: ["M7 7h10v10H7Z"],
  settings: ["M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z", "m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4L17 17a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V4a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z"],
  trash: ["M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"],
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 18, className = "", style }: { name: IconName; size?: number; className?: string; style?: CSSProperties }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={`icon ${className}`} style={style} aria-hidden="true">{paths[name].map((d, index) => <path key={index} d={d} />)}</svg>;
}

export function BrandMark({ large = false, logoUrl }: { large?: boolean; logoUrl?: string | null }) {
  return <span className={`brand-mark ${large ? "large" : ""} ${logoUrl ? "has-custom-logo" : ""}`}><img src={logoUrl || agentLogo} alt="" /></span>;
}
