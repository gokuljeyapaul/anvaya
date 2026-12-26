/** Flat, as if cut from the same paper as everything else. */
const PATHS = {
  back: <path d="M14.500 3.500L6 12l8.500 8.500 2.600-2.600L11.200 12l5.900-5.900z" />,
  play: <path d="M7 3.500l13.500 8.500L7 20.500z" />,
  stop: <path d="M6 6h12v12H6z" />,
  microphone: (
    <path d="M12 2a3.800 3.800 0 013.800 3.800v5.400a3.800 3.800 0 01-7.600 0V5.800A3.800 3.800 0 0112 2zM4.500 11h2.600a4.900 4.900 0 009.800 0h2.600a7.500 7.500 0 01-6.200 7.300V22h-2.600v-3.700A7.500 7.500 0 014.500 11z" />
  ),
  pen: (
    <path d="M3.500 20.500l1.300-5.600L15.600 4.100l4.300 4.300L9.100 19.200zM16.800 2.900l1.600-1.200 4 4-1.300 1.500z" />
  ),
  plus: <path d="M10.300 4h3.400v6.300H20v3.400h-6.300V20h-3.400v-6.300H4v-3.400h6.300z" />,
  lamp: <path d="M12 2q5 5.200 0 9.600-5-4.400 0-9.600zM2.500 13h19q-2 6-7 7v2h-5v-2q-5-1-7-7z" />,
}

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}
