/**
 * Digital Asset Links for the Android app (a Trusted Web Activity built with PWABuilder or Bubblewrap): tells Android that the
 * Play Store app and this site belong together, so the app opens full screen without a browser bar. Set in the environment:
 *   ANDROID_PACKAGE       the app's package name, e.g. com.wealthorabet.app
 *   ANDROID_CERT_SHA256   the SHA-256 signing certificate fingerprint(s) from Play Console → App integrity (comma-separated)
 * Without them this returns an empty list.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE?.trim();
  const prints = (process.env.ANDROID_CERT_SHA256 ?? "").split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  const body = pkg && prints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: prints } }]
    : [];
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
