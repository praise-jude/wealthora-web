import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const mediaHost = process.env.NEXT_PUBLIC_MEDIA_HOST;
// Live video players (lib/stream.ts): YouTube, Twitch, Vimeo, plus a licensed provider listed in STREAM_HOSTS.
const streamHosts = ["www.youtube-nocookie.com", "www.youtube.com", "player.twitch.tv", "player.vimeo.com", ...(process.env.STREAM_HOSTS ?? "").split(",").map((h) => h.trim()).filter((h) => /^[a-z0-9.-]+$/i.test(h))];

// Next.js injects inline bootstrap scripts, so 'unsafe-inline' is needed for scripts
// unless you move to nonce-based CSP in proxy.ts. Dev also needs 'unsafe-eval' for HMR.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${mediaHost ? ` https://${mediaHost}` : ""}`,
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  `frame-src 'self' ${streamHosts.map((h) => `https://${h}`).join(" ")}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(self), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  // Self-contained server bundle for Docker / any Node host (see Dockerfile).
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["pg"],
  reactStrictMode: true,
  compress: true,

  images: {
    formats: ["image/avif", "image/webp"],
    // Property photography from object storage. Set NEXT_PUBLIC_MEDIA_HOST.
    remotePatterns: mediaHost ? [{ protocol: "https", hostname: mediaHost }] : [],
  },

  async headers() {
    return [
      // Every page except the embeddable widgets refuses to be shown inside other sites (clickjacking).
      { source: "/:path((?!embed/).*)", headers: securityHeaders },
      // Widgets (/embed/...) may be framed by any site; they only show public tips and never take input or money.
      {
        source: "/embed/:path*",
        headers: [
          ...securityHeaders.filter((h) => h.key !== "X-Frame-Options" && h.key !== "Content-Security-Policy" && h.key !== "Cross-Origin-Opener-Policy"),
          { key: "Content-Security-Policy", value: csp.replace("frame-ancestors 'none'", "frame-ancestors *") },
          { key: "Cache-Control", value: "public, max-age=300" },
        ],
      },
      // Signed-in areas must never be cached by shared caches or indexed.
      {
        source: "/:area(dashboard|admin|agent)/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },

  async redirects() {
    return [
      { source: "/home", destination: "/", permanent: true },
      { source: "/login", destination: "/sign-in", permanent: true },
      { source: "/register", destination: "/sign-up", permanent: true },
    ];
  },
};

export default nextConfig;
