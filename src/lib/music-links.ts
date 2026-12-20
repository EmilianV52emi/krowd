// Spotify / YouTube links shared for a party: recognise them, and read a title + cover
// through the platform's public oEmbed (noembed.com as a fallback if that fails).

export type MusicPlatform = 'spotify' | 'youtube' | 'youtube_music';
export type MusicKind = 'track' | 'playlist' | 'album' | 'artist' | 'video' | 'other';
export type MusicLink = { url: string; platform: MusicPlatform; kind: MusicKind };

/** Pulls the first link out of whatever was pasted ("Check this out: https://…"). */
function firstUrl(text: string) {
  return text.match(/https?:\/\/\S+/i)?.[0]?.replace(/[)\].,]+$/, '') ?? null;
}

export function parseMusicLink(text: string): MusicLink | null {
  const raw = firstUrl(text.trim());
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw.replace(/^http:/i, 'https:'));
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname;

  if (host === 'open.spotify.com' || host === 'spotify.com' || host === 'spotify.link') {
    // open.spotify.com/intl-ro/playlist/… → playlist
    const type = path.split('/').filter((p) => p && !p.startsWith('intl-'))[0];
    const kind: MusicKind =
      type === 'track' || type === 'episode'
        ? 'track'
        : type === 'playlist' || type === 'album' || type === 'artist'
          ? type
          : 'other';
    u.search = ''; // drop ?si=… share trackers
    return { url: u.toString(), platform: 'spotify', kind };
  }

  if (host === 'music.youtube.com') {
    const kind: MusicKind = path.startsWith('/playlist') ? 'playlist' : path.startsWith('/watch') ? 'track' : 'other';
    return { url: u.toString(), platform: 'youtube_music', kind };
  }

  if (host === 'youtu.be' || host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com') {
    const kind: MusicKind = path.startsWith('/playlist') ? 'playlist' : 'video';
    if (host === 'm.youtube.com') u.hostname = 'www.youtube.com';
    u.searchParams.delete('si');
    return { url: u.toString(), platform: 'youtube', kind };
  }

  return null;
}

async function getJson(url: string, ms = 5000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    return (await res.json()) as { title?: string; thumbnail_url?: string; error?: string };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Title and cover for a link, or nulls if the platform won't say. Never throws. */
export async function lookupMusicLink(link: MusicLink): Promise<{ title: string | null; thumbnail: string | null }> {
  const asYouTube = link.url.replace('://music.youtube.com', '://www.youtube.com');
  const official =
    link.platform === 'spotify'
      ? `https://open.spotify.com/oembed?url=${encodeURIComponent(link.url)}`
      : `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(asYouTube)}`;
  const data =
    (await getJson(official)) ??
    (await getJson(`https://noembed.com/embed?url=${encodeURIComponent(link.platform === 'spotify' ? link.url : asYouTube)}`));
  if (!data || data.error) return { title: null, thumbnail: null };
  return { title: data.title?.slice(0, 200) ?? null, thumbnail: data.thumbnail_url ?? null };
}
