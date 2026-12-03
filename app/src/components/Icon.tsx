const PATHS: Record<string, string> = {
  box: "M3.5 8.5 12 4l8.5 4.5v7L12 20l-8.5-4.5zM12 12l8.5-4.5M12 12v8M12 12 3.5 7.5",
  tag: "M4 12.5V5a1 1 0 0 1 1-1h7.5l7.5 7.5-8.5 8.5zM8 8h.01",
  cart: "M3 4h2l2.5 11h10L20 7H6M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm5.5-1.5L21 21",
  settings:
    "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM4 12c0-.6.1-1.2.2-1.7l-1.7-1.3 2-3.4 2 .8c.9-.7 1.9-1.2 3-1.5L10 3h4l.5 1.9c1.1.3 2.1.8 3 1.5l2-.8 2 3.4-1.7 1.3c.1.5.2 1.1.2 1.7s-.1 1.2-.2 1.7l1.7 1.3-2 3.4-2-.8c-.9.7-1.9 1.2-3 1.5L14 21h-4l-.5-1.9c-1.1-.3-2.1-.8-3-1.5l-2 .8-2-3.4 1.7-1.3C4.1 13.2 4 12.6 4 12z",
  truck: "M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 7 19zm10 0a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z",
  camera: "M4 8h3l1.5-2h7L17 8h3v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  bolt: "M13 2 4 14h6l-1 8 9-12h-6z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  layers: "M12 3 3 8l9 5 9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5",
  shield: "M12 3l8 3v6c0 4.5-3.4 7.6-8 9-4.6-1.4-8-4.5-8-9V6z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-13v5l3.5 2",
  upload: "M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 16v4h16v-4",
  arrow: "M5 12h14m0 0-6-6m6 6-6 6",
  alert: "M12 3 2.5 20h19zM12 9v5m0 3h.01",
};

export function Icon({ name, size = 18 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name] ?? PATHS.box} />
    </svg>
  );
}
