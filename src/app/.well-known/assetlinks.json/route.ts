/**
 * Digital Asset Links for the Android app (a Trusted Web Activity built with PWABuilder or Bubblewrap): tells Android that the
 * Play Store app and this site belong together, so the app opens full screen without a browser bar. Set in the environment:
 *   ANDROID_PACKAGE       the app's package name, e.g. com.wealthorabet.app
 *   ANDROID_CERT_SHA256   the SHA-256 signing certificate fingerprint(s) from Play Console → App integrity (comma-separated)
 * Without them this returns an empty list.
 */
export const dynamic = "force-dynamic";

/** The APK on the site (built with PWABuilder): used when the environment doesn't set its own values. Fingerprints are public. */
const APP_PACKAGE = "com.wealthorabet.app";
const APP_CERT = "1F:98:F1:90:0A:AA:FD:F7:A7:88:59:35:4F:B9:F5:41:10:52:54:8E:0A:3D:93:28:01:F9:DC:41:C3:70:38:CD";

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE?.trim() || APP_PACKAGE;
  // Our own key always, plus any from the environment (the Play Store re-signs apps with its own key: add that one there).
  const prints = [APP_CERT, ...(process.env.ANDROID_CERT_SHA256 ?? "").split(",")].map((s) => s.trim().toUpperCase()).filter((s, i, all) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s) && all.indexOf(s) === i);
  const body = pkg && prints.length
    ? [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: prints } }]
    : [];
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600" } });
}
