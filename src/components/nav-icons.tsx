const icons: Record<string, React.ReactNode> = {
  guide: (
    <path d="M4 4.5c1.8-.8 3.8-.8 5.5 0v11.5c-1.7-.8-3.7-.8-5.5 0V4.5ZM20 4.5c-1.8-.8-3.8-.8-5.5 0v11.5c1.7-.8 3.7-.8 5.5 0V4.5Z" />
  ),
  dashboard: <path d="M4 13h3v6H4v-6ZM10.5 8h3v11h-3V8ZM17 4h3v15h-3V4Z" />,
  usage: <path d="M12 3 5 13h5.5L10 21l7-10h-5.5L12 3Z" />,
  project: <path d="M4 5h6l1.5 2H20v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />,
  subscriptions: (
    <path d="M6 3h9l3 3v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM9 9h6M9 12.5h6M9 16h4" />
  ),
  apikeys: <path d="M9 13.5a4.5 4.5 0 1 1 4.243-6H21v4h-2v3h-3v-3h-2.757A4.5 4.5 0 0 1 9 13.5Z" />,
  topup: <path d="M3 6.5h18v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11ZM3 10h18M7 15h4" />,
  admin: (
    <path d="M12 2.5 5 5.5v6c0 4.7 3 8.4 7 9.5 4-1.1 7-4.8 7-9.5v-6L12 2.5Z" />
  ),
  reports: (
    <path d="M7 3h7l3 3v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM9 9h6M9 12.5h6M9 16h4" />
  ),
  settings: (
    <path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM19.4 12c0 .4 0 .8-.1 1.2l2 1.6-2 3.4-2.4-1a7.6 7.6 0 0 1-2 1.2l-.4 2.6h-4l-.4-2.6a7.6 7.6 0 0 1-2-1.2l-2.4 1-2-3.4 2-1.6a7 7 0 0 1 0-2.4l-2-1.6 2-3.4 2.4 1c.6-.5 1.3-.9 2-1.2L9.5 3h4l.4 2.6c.7.3 1.4.7 2 1.2l2.4-1 2 3.4-2 1.6c.1.4.1.8.1 1.2Z" />
  ),
};

export default function NavIcon({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {icons[name] ?? null}
    </svg>
  );
}
