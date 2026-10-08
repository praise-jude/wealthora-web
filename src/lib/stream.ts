/**
 * Live video for a match: the admin pastes a link to a stream the site has the rights to show, and members watch it in a player on
 * the match page. YouTube, Twitch and Vimeo links are turned into their embeddable players; a licensed streaming provider's player
 * works too once its address is listed in STREAM_HOSTS (comma-separated host names, also added to the page security policy).
 */

/** Player hosts always allowed (they are also in the Content-Security-Policy frame-src). */
export const STREAM_FRAME_HOSTS = ["www.youtube-nocookie.com", "www.youtube.com", "player.twitch.tv", "player.vimeo.com"];
/** Extra player hosts from STREAM_HOSTS (a licensed provider). */
export const extraStreamHosts = () =>
  (process.env.STREAM_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter((h) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h));

/** Turn a pasted link into the player address saved on the fixture, or say what is wrong. */
export function toEmbed(raw: string): { url: string } | { error: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { error: "Paste the full link, starting with https://" };
  }
  if (u.protocol !== "https:") return { error: "The link must start with https://" };
  const host = u.hostname.toLowerCase().replace(/^m\./, "www.");
  // YouTube: watch?v=ID, youtu.be/ID, /live/ID, /embed/ID.
  if (/(^|\.)youtube\.com$|^youtu\.be$|(^|\.)youtube-nocookie\.com$/.test(host)) {
    const id = host === "youtu.be" ? u.pathname.slice(1) : u.searchParams.get("v") ?? /^\/(?:live|embed|shorts)\/([\w-]{6,20})/.exec(u.pathname)?.[1] ?? "";
    if (!/^[\w-]{6,20}$/.test(id)) return { error: "That YouTube link doesn't point to a video or live stream." };
    return { url: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1` };
  }
  // Twitch: twitch.tv/CHANNEL. The site's own address is added when the player is shown (Twitch requires it).
  if (/(^|\.)twitch\.tv$/.test(host)) {
    const channel = u.pathname.split("/").filter(Boolean)[0] ?? "";
    if (!/^\w{3,25}$/.test(channel)) return { error: "That Twitch link doesn't point to a channel." };
    return { url: `https://player.twitch.tv/?channel=${channel}&muted=true` };
  }
  if (/(^|\.)vimeo\.com$/.test(host)) {
    const id = /(\d{5,12})/.exec(u.pathname)?.[1];
    if (!id) return { error: "That Vimeo link doesn't point to a video or event." };
    return { url: u.hostname === "player.vimeo.com" ? u.toString() : `https://player.vimeo.com/video/${id}?autoplay=1&muted=1` };
  }
  if (extraStreamHosts().includes(host)) return { url: u.toString() };
  return { error: "Use a YouTube, Twitch or Vimeo link, or your licensed provider's player link (its address must be listed in STREAM_HOSTS)." };
}

/** The player address to put in the page (Twitch needs the site's host name as "parent"). */
export function playerSrc(saved: string, siteUrl: string): string {
  if (!saved.startsWith("https://player.twitch.tv/")) return saved;
  const parent = new URL(siteUrl).hostname;
  return `${saved}&parent=${encodeURIComponent(parent)}${parent.startsWith("www.") ? `&parent=${encodeURIComponent(parent.slice(4))}` : ""}`;
}
