/**
 * Icon glyphs ported from the approved prototype
 * (docs/design/bitelog-ios27-prototype.html).
 */

const GLYPHS: Record<string, string> = {
  mark: "M6 3v7a2 2 0 0 0 4 0V3M8 3v18M18 21V3c-3 2-4 5-4 8h4",
  today: "M12 3a9 9 0 1 0 9 9M12 3v4m9 5h-4m-5 0 3-3",
  diary:
    "M4 6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM8 8h8m-8 4h8m-8 4h5",
  foods: "M4 10h16a8 8 0 0 1-16 0Zm2-4h12M9 3h6",
  settings: "M4 6h16M4 12h16M4 18h16",
  left: "m14 6-6 6 6 6",
  right: "m10 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  plus: "M12 5v14M5 12h14",
  close: "m6 6 12 12M18 6 6 18",
  day: "m13 2-8 12h7l-1 8 8-12h-7l1-8Z",
  rest: "M20.4 15.1A8.5 8.5 0 0 1 8.9 3.6 8.5 8.5 0 1 0 20.4 15.1Z",
  search: "M10.5 5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Zm5 9.5 5 5",
  download: "M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4",
  egg: "M19 14a7 7 0 1 1-14 0c0-4 3.3-10 7-10s7 6 7 10Z",
  fish: "M16 12c-2-4-6-5-11-2l-2 2 2 2c5 3 9 2 11-2Zm0 0 5-4v8l-5-4ZM8 12h.1",
  shake: "M7 6h10l-1 15H8L7 6Zm-1 0h12M10 3h4M10 12h4",
};

export type IconName = keyof typeof GLYPHS | string;

export function Icon({
  name,
  className = "",
}: {
  name: IconName;
  className?: string;
}) {
  const path = GLYPHS[name] ?? GLYPHS.foods;
  return (
    <svg
      className={`ico ${className}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {name === "settings" ? (
        <>
          <path d={path} />
          <circle cx="9" cy="6" r="2.3" fill="currentColor" stroke="none" />
          <circle cx="15" cy="12" r="2.3" fill="currentColor" stroke="none" />
          <circle cx="10" cy="18" r="2.3" fill="currentColor" stroke="none" />
        </>
      ) : (
        <path d={path} />
      )}
    </svg>
  );
}
