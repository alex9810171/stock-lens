const PATHS = {
  overview: 'M7 3v4M7 15v5M5 7h4v8H5zM17 4v4M17 14v6M15 8h4v6h-4z',
  valuation:
    'M5 19 19 5M7.5 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16.5 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  revenue: 'M4 20h16M7 16v-4M12 16V5M17 16V9',
  eps: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8v8M8 12h8',
  institutional: 'M4 20h16M6 17v-6M10 17v-6M14 17v-6M18 17v-6M3.5 8 12 4l8.5 4z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  chat: 'M5 5h14v11h-8l-5 4v-4H5z',
  close: 'M6 6l12 12M18 6 6 18',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  star: 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5L12 16.6 7.1 19.2l.9-5.5-4-3.9 5.5-.8z',
  starred: 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5L12 16.6 7.1 19.2l.9-5.5-4-3.9 5.5-.8z',
}

export type IconName = keyof typeof PATHS

/** 裝飾用圖示，旁邊一定要有文字或 aria-label */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg className={name === 'starred' ? 'icon filled' : 'icon'} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
