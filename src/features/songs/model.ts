/** Our songs: which music links are accepted (same list as the database's song_link_ok) and where to look a song up. */
export type Song = {
  id: string;
  couple_id: string;
  added_by: string | null;
  title: string;
  artist: string | null;
  url: string | null;
  note: string | null;
  folder_id: string | null;
  is_ours: boolean;
  created_at: string;
  updated_at: string;
};

export type Service = 'spotify' | 'apple' | 'youtube' | 'deezer' | 'soundcloud' | 'tidal' | 'amazon' | 'anghami';

const HOSTS: Record<string, Service> = {
  'open.spotify.com': 'spotify',
  'spotify.link': 'spotify',
  'music.apple.com': 'apple',
  'music.youtube.com': 'youtube',
  'www.youtube.com': 'youtube',
  'youtube.com': 'youtube',
  'm.youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'www.deezer.com': 'deezer',
  'deezer.com': 'deezer',
  'link.deezer.com': 'deezer',
  'deezer.page.link': 'deezer',
  'soundcloud.com': 'soundcloud',
  'on.soundcloud.com': 'soundcloud',
  'm.soundcloud.com': 'soundcloud',
  'tidal.com': 'tidal',
  'listen.tidal.com': 'tidal',
  'music.amazon.com': 'amazon',
  'music.amazon.fr': 'amazon',
  'music.amazon.co.uk': 'amazon',
  'music.amazon.de': 'amazon',
  'music.amazon.ca': 'amazon',
  'anghami.com': 'anghami',
  'www.anghami.com': 'anghami',
  'play.anghami.com': 'anghami',
};

export const SERVICE_NAMES: Record<Service, string> = {
  spotify: 'Spotify',
  apple: 'Apple Music',
  youtube: 'YouTube',
  deezer: 'Deezer',
  soundcloud: 'SoundCloud',
  tidal: 'TIDAL',
  amazon: 'Amazon Music',
  anghami: 'Anghami',
};

/** The music service a link belongs to, or null when the link is not one we accept. */
export function serviceOf(url: string | null | undefined): Service | null {
  const m = /^https:\/\/([^/?#:\s]+)([/?#]\S*)?$/.exec((url ?? '').trim());
  return m ? (HOSTS[m[1].toLowerCase()] ?? null) : null;
}

/** Search pages, for a song saved without a link. */
export function searchLinks(title: string, artist?: string | null): { service: Service; url: string }[] {
  const q = encodeURIComponent([title, artist].filter(Boolean).join(' ').trim());
  return [
    { service: 'spotify', url: `https://open.spotify.com/search/${q}` },
    { service: 'apple', url: `https://music.apple.com/search?term=${q}` },
    { service: 'youtube', url: `https://music.youtube.com/search?q=${q}` },
  ];
}

/** "Our song" first, then the newest. */
export const sortSongs = (songs: Song[]) => [...songs].sort((a, b) => Number(b.is_ours) - Number(a.is_ours) || (a.created_at < b.created_at ? 1 : -1));
