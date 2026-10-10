/**
 * Live video for a match: the admin pastes a link to a stream the site has the rights to show, and members watch it in a player on
 * the match page. YouTube, Twitch, Vimeo, Facebook, Dailymotion and Kick links are turned into their embeddable players; a licensed
 * streaming provider's player works too once its address is approved in Admin → Settings ("Licensed video providers") or listed in
 * STREAM_HOSTS (comma-separated host names).
 */

/** Player hosts always allowed (they are also in the Content-Security-Policy frame-src). */
export const STREAM_FRAME_HOSTS = ["www.youtube-nocookie.com", "www.youtube.com", "player.twitch.tv", "player.vimeo.com", "www.facebook.com", "www.dailymotion.com", "player.kick.com"];
/** Extra player hosts from STREAM_HOSTS (a licensed provider). */
export const parseHosts = (list: string) =>
  list
    .split(/[\s,]+/)
    .map((h) => h.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, ""))
    .filter((h) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h));
export const extraStreamHosts = () => parseHosts(process.env.STREAM_HOSTS ?? "");

/** Turn a pasted link into the player address saved on the fixture, or say what is wrong. `approved`: licensed provider hosts from Settings. */
export function toEmbed(raw: string, approved: string[] = []): { url: string } | { error: string } {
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
  // Facebook: a page's video or live link (facebook.com/PAGE/videos/ID, facebook.com/watch/?v=ID, /watch/live/?v=ID, /reel/ID).
  if (/(^|\.)facebook\.com$|^fb\.watch$/.test(host)) {
    if (host === "fb.watch") return { error: "Open that fb.watch link, then copy the full facebook.com address from your browser and paste it here." };
    const id = u.searchParams.get("v") ?? /\/(?:videos|reel)\/(?:[^/]+\/)?(\d{6,20})/.exec(u.pathname)?.[1] ?? "";
    if (!/^\d{6,20}$/.test(id)) return { error: "That Facebook link doesn't point to a video or live stream. Open the live video and copy its address." };
    const href = /\/videos\//.test(u.pathname) ? `https://www.facebook.com${u.pathname.slice(0, u.pathname.indexOf(id) + id.length)}` : `https://www.facebook.com/watch/?v=${id}`;
    return { url: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(href)}&show_text=false&autoplay=true&mute=1&width=1280` };
  }
  // Dailymotion: dailymotion.com/video/ID or dai.ly/ID.
  if (/(^|\.)dailymotion\.com$|^dai\.ly$/.test(host)) {
    const id = host === "dai.ly" ? u.pathname.slice(1) : /\/(?:embed\/)?video\/([a-zA-Z0-9]{5,12})/.exec(u.pathname)?.[1] ?? u.searchParams.get("video") ?? "";
    if (!/^[a-zA-Z0-9]{5,12}$/.test(id)) return { error: "That Dailymotion link doesn't point to a video or live stream." };
    return { url: `https://www.dailymotion.com/embed/video/${id}?autoplay=1&mute=1` };
  }
  // Kick: kick.com/CHANNEL.
  if (/(^|\.)kick\.com$/.test(host)) {
    const channel = host === "player.kick.com" ? u.pathname.slice(1) : u.pathname.split("/").filter(Boolean)[0] ?? "";
    if (!/^[\w-]{3,30}$/.test(channel)) return { error: "That Kick link doesn't point to a channel." };
    return { url: `https://player.kick.com/${channel}?muted=true&autoplay=true` };
  }
  if (/(^|\.)(x|twitter)\.com$/.test(host)) return { error: "X (Twitter) videos can't be played on other sites. Use the same stream's YouTube, Facebook or Twitch link." };
  if (extraStreamHosts().includes(host) || approved.includes(host)) return { url: u.toString() };
  return {
    error: `${host} isn't an approved video site. Use a YouTube, Facebook, Twitch, Vimeo, Dailymotion or Kick link, or add your licensed provider's address in Admin → Settings → Licensed video providers. Only add streams you have the rights to show.`,
  };
}

/** The player address to put in the page (Twitch needs the site's host name as "parent"). */
export function playerSrc(saved: string, siteUrl: string): string {
  if (!saved.startsWith("https://player.twitch.tv/")) return saved;
  const parent = new URL(siteUrl).hostname;
  return `${saved}&parent=${encodeURIComponent(parent)}${parent.startsWith("www.") ? `&parent=${encodeURIComponent(parent.slice(4))}` : ""}`;
}
