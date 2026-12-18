import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  // "standalone" crea una cartella con solo i file necessari per avviare il sito:
  // l'immagine Docker finale resta piccola (niente node_modules completo).
  output: "standalone",
  // In un monorepo Next deve sapere dov'è la radice, per copiare le dipendenze giuste.
  outputFileTracingRoot: path.join(import.meta.dirname, "../../"),
  // Non scrivere "X-Powered-By: Next.js" in ogni risposta: è un'informazione utile solo a chi
  // cerca siti con una versione di Next che ha un bug noto.
  poweredByHeader: false,
  // Intestazioni di sicurezza su tutte le risposte (spiegate in docs/sicurezza.md).
  // La Content-Security-Policy no: cambia a ogni pagina, la scrive proxy.ts.
  async headers() {
    return [
      {
        source: "/:percorso*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
  // Pagine che non esistono più (vedi D26 in docs/decisioni.md): chi ha un vecchio link
  // finisce nella sezione giusta della home invece che su "pagina non trovata".
  // permanent: false (codice 307) perché in futuro un catalogo potrebbe tornare.
  async redirects() {
    return [
      { source: "/viaggi", destination: "/#prossimo-viaggio", permanent: false },
      { source: "/come-funziona", destination: "/#faq", permanent: false },
      // Gli stessi indirizzi nelle altre lingue (vedi D28): /en/viaggi → /en#prossimo-viaggio.
      { source: "/:lingua(en|ar)/viaggi", destination: "/:lingua#prossimo-viaggio", permanent: false },
      { source: "/:lingua(en|ar)/come-funziona", destination: "/:lingua#faq", permanent: false },
    ];
  },
};

export default config;
