// La palabra "bitti" del logo, con los puntos de las i en lima. Mismo dibujo que en la landing.
const T = 'M955 352h53v51h37v45h-37v58q0 21 18 21 10 0 17-6l15 40q-18 14-43 14-60 0-60-63v-64h-27v-45h27Z'

export default function PalabraBitti({ className }) {
  return (
    <svg className={className} viewBox="670 328 580 247" role="img" aria-label="BITTI">
      <g fill="var(--surface-cream)">
        <rect x="670" y="335" width="53" height="237" rx="3" />
        <path fillRule="evenodd" d="M700 486a74 88 0 1 0 148 0 74 88 0 1 0-148 0ZM724 483a33 42 0 1 1 66 0 33 42 0 1 1-66 0Z" />
        <path d="M865 403h52v169h-52Z" />
        <path d={T} />
        <path d={T} transform="translate(127)" />
        <path d="M1198 403h52v169h-52Z" />
      </g>
      <g fill="var(--lime)">
        <rect x="865" y="328" width="52" height="52" rx="9" />
        <rect x="1198" y="328" width="52" height="52" rx="9" />
      </g>
    </svg>
  )
}
