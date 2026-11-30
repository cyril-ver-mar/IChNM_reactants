import './globals.css';

export const metadata = {
  title: 'Инвентарь реактивов',
  description: 'Учёт реактивов лаборатории: поиск, структуры, остатки и журнал.'
};

export const viewport = {
  width: 'device-width',
  initialScale: 1
};

export default function RootLayout({ children }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
