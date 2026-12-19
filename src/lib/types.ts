import type { AccentName } from '@/design/tokens';
import type { AvatarSpec } from '@/design/components/avatar-spec';

export type Presentation = 'girl' | 'boy' | 'neutral' | null;

export type Profile = {
  id: string;
  display_name: string;
  nickname: string | null;
  pronouns: string | null;
  presentation: Presentation;
  avatar: Partial<AvatarSpec>;
  accent: AccentName;
  locale: string;
  timezone: string;
  notification_previews: boolean;
  /** Spicy game cards: drawn only when both partners say yes. */
  games_spicy: boolean;
  push_love: boolean;
  push_play: boolean;
  push_plans: boolean;
  onboarded: boolean;
};

export type Couple = { id: string; name: string | null; started_on: string | null; created_at: string };

export type Biome = 'floating-island' | 'dream-garden' | 'space-planet' | 'beach' | 'magic-forest';
export type World = { couple_id: string; sparks: number; biome: Biome; placed: unknown[] };

export type MemoryFolder = {
  id: string;
  couple_id: string;
  created_by: string;
  title: string;
  place_name: string | null;
  place_detail: string | null;
  latitude: number | null;
  longitude: number | null;
  visited_on: string;
  emoji: string | null;
  tint: string | null;
  cover_item_id: string | null;
  is_private: boolean;
  created_at: string;
  updated_at: string;
};

export type MemoryKind = 'photo' | 'video' | 'audio' | 'note' | 'sticker';

export type MemoryItem = {
  id: string;
  couple_id: string;
  folder_id: string;
  author_id: string;
  kind: MemoryKind;
  storage_path: string | null;
  mime: string | null;
  caption: string | null;
  body: string | null;
  sticker: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  taken_at: string | null;
  created_at: string;
};

export type NudgeKind = 'hug' | 'kiss' | 'thinking' | 'proud' | 'miss' | 'flower' | 'laugh';
export type Nudge = { id: string; couple_id: string; sender_id: string; kind: NudgeKind; created_at: string; seen_at: string | null };

export type Mood = 'sunny' | 'calm' | 'cloudy' | 'rainy' | 'stormy' | 'sparkly';
export type Need = 'hug' | 'laugh' | 'encourage' | 'play' | 'talk' | 'quiet' | 'space';
export type MoodCheckin = { id: string; user_id: string; couple_id: string | null; mood: Mood; energy: number; need: Need | null; shared: boolean; created_at: string };

export type EventKind = 'anniversary' | 'first_meeting' | 'first_date' | 'birthday' | 'trip' | 'milestone' | 'other';
export type CoupleEvent = { id: string; couple_id: string; title: string; starts_on: string; kind: EventKind; yearly: boolean };

export type HouseProject = { id: string; couple_id: string; name: string; style: string | null; favorite: boolean; rev: number; created_at: string; updated_at: string };

export type ReminderPrefs = { user_id: string; enabled: boolean; cadence: 'daily' | 'weekly' | 'monthly'; hour: number; minute: number; weekday: number; on_this_day: boolean };
