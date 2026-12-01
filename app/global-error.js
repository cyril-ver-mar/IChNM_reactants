'use client';

export default function GlobalError({ error, reset }) {
  return (
    <html lang="ru">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: '2rem', color: '#1d2430' }}>
        <p style={{ letterSpacing: '0.08em', textTransform: 'uppercase', color: '#0e5f5a', fontWeight: 700 }}>Ошибка сайта</p>
        <h1>Сайт не загрузился</h1>
        <p>{error?.message || 'Неизвестная ошибка'}</p>
        {error?.digest ? <p style={{ fontFamily: 'ui-monospace, monospace' }}>Код: {error.digest}</p> : null}
        <button type="button" onClick={() => reset()}>Повторить</button>
      </body>
    </html>
  );
}
