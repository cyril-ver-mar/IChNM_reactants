'use client';

export default function Error({ error, reset }) {
  return (
    <main className="app">
      <section className="panel">
        <p className="kicker">Ошибка страницы</p>
        <h1>Страница не открылась</h1>
        <p>{error?.message || 'Неизвестная ошибка'}</p>
        {error?.digest ? <p className="mono">Код: {error.digest}</p> : null}
        <button type="button" className="primary" onClick={() => reset()}>Повторить</button>
      </section>
    </main>
  );
}
