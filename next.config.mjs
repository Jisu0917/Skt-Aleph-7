const pages = process.env.STUDY_PAGES === "1";
const basePath = pages ? "/Skt-Aleph-7" : "";
const url = process.env.SUPABASE_URL?.trim().replace(/\/$/, "");
const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
if (
  pages &&
  (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url ?? "") ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key ?? ""))
) {
  throw new Error("Pages requires a Supabase URL and a publishable key.");
}

export default {
  basePath,
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_STUDY_URL: url || "",
    NEXT_PUBLIC_STUDY_KEY: key || "",
  },
  ...(pages
    ? {
        output: "export",
        // The browser uses the remote authenticated API.
        pageExtensions: ["tsx", "jsx"],
        trailingSlash: true,
      }
    : {
        serverExternalPackages: ["@electric-sql/pglite"],
        async headers() {
          return [
            {
              source: "/:path*",
              headers: [
                { key: "X-Content-Type-Options", value: "nosniff" },
                {
                  key: "Content-Security-Policy",
                  value:
                    "object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
                },
                { key: "Referrer-Policy", value: "no-referrer" },
              ],
            },
          ];
        },
      }),
  experimental: { cpus: 2 },
  poweredByHeader: false,
};
