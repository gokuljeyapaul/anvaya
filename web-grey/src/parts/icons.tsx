const PATHS = {
  back: <path d="M15 5l-7 7 7 7" />,
  play: <path d="M8 5l11 7-11 7z" fill="currentColor" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />,
  microphone: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0014 0M12 18v3" />
    </>
  ),
  pen: <path d="M4 20l1-4L16 5l3 3L8 19z" />,
  picture: (
    <>
      <rect x="3" y="6" width="18" height="14" rx="3" />
      <path d="M8 6l1.5-2h5L16 6" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  page: <path d="M6 3h8l4 4v14H6zM9 11h6M9 15h6" />,
  lock: <path d="M7 11V8a5 5 0 0110 0v3M5 11h14v9H5z" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c-5 5-5 12 0 17M12 3.5c5 5 5 12 0 17" />
    </>
  ),
  home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  circles: (
    <>
      <circle cx="12" cy="12" r="3" />
      <circle cx="12" cy="12" r="8.5" />
    </>
  ),
}

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}
