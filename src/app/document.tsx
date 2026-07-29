import stylesheet from "./app.css?url";

/**
 * The HTML shell.
 *
 * Redwood renders this around every route. The stylesheet is imported through
 * Vite's `?url` form, which yields the dev path and the hashed build path from
 * one specifier; a bare `import "./app.css"` in a server component emits no
 * link, and the document renders unstyled. The fonts stay a linked stylesheet
 * because they are fetched from Google's CDN, which the Content-Security-Policy
 * in `headers.ts` names explicitly.
 *
 * IBM Plex is here because the interface is dense and numeric: Plex Mono has
 * tabular figures and unambiguous glyph pairs, so a column of sequence numbers
 * and a 54-character sticker string both stay readable at 11px.
 */
export const Document: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <html lang="en">
    <head>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="color-scheme" content="dark" />
      <title>Cube</title>
      <link rel="stylesheet" href={stylesheet} precedence="high" />
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap"
        precedence="first"
      />
      <link rel="modulepreload" href="/src/client.tsx" />
    </head>
    <body>
      {children}
      <script>import("/src/client.tsx")</script>
    </body>
  </html>
);
