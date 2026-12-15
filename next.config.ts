import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Fotos ya comprimidas en el navegador (máx. 2 MB) + margen del multipart.
      bodySizeLimit: "4mb",
    },
  },
  // El reinicio de la demo (acción de /admin) lee las fotos del disco: tienen que viajar con su función.
  outputFileTracingIncludes: {
    "/admin": ["./src/lib/demo/assets/**/*"],
  },
  // El enlace del comensal es secreto: ni una web enlazada ni un script reciben el Referer.
  async headers() {
    return [{ source: "/:slug/reserva/:token", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
