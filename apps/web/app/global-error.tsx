'use client';
// Last-resort boundary (errors in the root layout). Must render its own <html>.
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="kk">
      <body
        style={{
          fontFamily: 'system-ui, sans-serif',
          display: 'grid',
          placeItems: 'center',
          minHeight: '100dvh',
          margin: 0,
        }}
      >
        <div style={{ textAlign: 'center', padding: 24 }}>
          <h1 style={{ fontSize: 20 }}>Бірдеңе дұрыс болмады · Что-то пошло не так</h1>
          <button
            onClick={reset}
            style={{
              minHeight: 48,
              padding: '0 20px',
              borderRadius: 12,
              border: 0,
              background: '#111827',
              color: '#fff',
              fontWeight: 600,
            }}
          >
            Қайталау · Повторить
          </button>
        </div>
      </body>
    </html>
  );
}
