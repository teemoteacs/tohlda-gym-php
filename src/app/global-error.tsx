"use client";

import { TohldaLogo } from "@/components/Logo";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <title>Something broke | TOHLDA Fitness Gym</title>
        <link rel="stylesheet" href="/assets/app.css" />
        <link rel="stylesheet" href="/assets/css/login.css" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem('tohlda-gym:theme')==='light')document.documentElement.dataset.theme='light';}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <main className="status-shell">
          <div className="status-card">
            <TohldaLogo className="brand-logo" />
            <p className="status-code">Error</p>
            <h1 className="status-title">Something broke.</h1>
            <p className="status-body">The app failed to load. Try again. If it keeps happening, tell the admin.</p>
            <div className="status-actions">
              <button type="button" className="btn btn-primary" onClick={() => reset()}>
                Try again
              </button>
              {/* Plain anchor: the router may be the thing that failed. */}
              <a className="btn btn-secondary" href="/login">
                Go to sign in
              </a>
            </div>
            {error.digest && <p className="status-digest">Reference {error.digest}</p>}
          </div>
        </main>
      </body>
    </html>
  );
}
