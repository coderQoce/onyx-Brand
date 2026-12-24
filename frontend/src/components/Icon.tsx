import type { SVGProps } from 'react'

export type IconName =
  | 'search'
  | 'heart'
  | 'bag'
  | 'user'
  | 'menu'
  | 'close'
  | 'chevronDown'
  | 'arrowLeft'
  | 'arrowRight'
  | 'delivery'
  | 'returns'
  | 'payment'
  | 'support'
  | 'instagram'

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName
}

export function Icon({ name, ...props }: IconProps) {
  const icon = {
    search: (
      <>
        <circle cx="10.8" cy="10.8" r="6.6" />
        <path d="m16 16 4.1 4.1" />
      </>
    ),
    heart: (
      <path d="M20.4 8.7c0 5.2-8.4 10.5-8.4 10.5S3.6 13.9 3.6 8.7a4.5 4.5 0 0 1 8.4-2.2 4.5 4.5 0 0 1 8.4 2.2Z" />
    ),
    bag: (
      <>
        <path d="M5 8h14l1 12H4L5 8Z" />
        <path d="M9 8V6a3 3 0 0 1 6 0v2" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="3.3" />
        <path d="M5 20a7 7 0 0 1 14 0" />
      </>
    ),
    menu: (
      <>
        <path d="M4 7h16" />
        <path d="M4 12h16" />
        <path d="M4 17h16" />
      </>
    ),
    close: (
      <>
        <path d="m6 6 12 12" />
        <path d="M18 6 6 18" />
      </>
    ),
    chevronDown: <path d="m6 9 6 6 6-6" />,
    arrowLeft: (
      <>
        <path d="M19 12H5" />
        <path d="m11 18-6-6 6-6" />
      </>
    ),
    arrowRight: (
      <>
        <path d="M5 12h14" />
        <path d="m13 6 6 6-6 6" />
      </>
    ),
    delivery: (
      <>
        <path d="M3 6h11v11H3zM14 10h4l3 3v4h-7z" />
        <circle cx="7.5" cy="19" r="1.5" />
        <circle cx="17.5" cy="19" r="1.5" />
      </>
    ),
    returns: (
      <>
        <path d="M4 8h12a5 5 0 0 1 0 10h-2" />
        <path d="m8 4-4 4 4 4" />
        <path d="M14 18h-4" />
      </>
    ),
    payment: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="1" />
        <path d="M3 10h18M7 15h4" />
      </>
    ),
    support: (
      <>
        <path d="M4 13v-2a8 8 0 0 1 16 0v2" />
        <path d="M4 12H3v5h4v-5H4ZM20 12h1v5h-4v-5h3Z" />
        <path d="M17 19a5 5 0 0 1-5 2" />
      </>
    ),
    instagram: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <path d="M17.5 6.5h.01" />
      </>
    ),
  }[name]

  return (
    <svg
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.5"
      viewBox="0 0 24 24"
      {...props}
    >
      {icon}
    </svg>
  )
}
