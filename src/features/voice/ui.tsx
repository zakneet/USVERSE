import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { Mic, Pause, Play, RotateCcw, Square } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Button, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { gradients, radius, space } from '@/design/tokens';
import { useMediaUri } from '@/features/places/media';
import { formatDuration, MAX_VOICE_SECONDS, waveBars } from './model';
import type { Recording } from './upload';

// Browsers record WebM (Chrome, Firefox) or MP4 (Safari); every current phone browser plays both.
function webMime() {
  if (Platform.OS !== 'web' || typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
}

const PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000, web: { mimeType: webMime(), bitsPerSecond: 64000 } };

/**
 * Plays a voice note, with a drawn waveform that fills as it plays. `ms` is the stored length (web recordings carry none).
 * `onColor` draws it in white, for a coloured bubble.
 */
export function VoicePlayer({ uri, ms, seed, tint, compact, onColor }: { uri: string | null; ms: number; seed: string; tint?: string; compact?: boolean; onColor?: boolean }) {
  const { t } = useTranslation();
  const { colors, accent } = useTheme();
  const player = useAudioPlayer(uri ? { uri } : null, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const color = onColor ? '#FFFFFF' : (tint ?? accent.base);
  const track = onColor ? 'rgba(255,255,255,0.35)' : colors.borderStrong;
  const glyph = onColor ? (tint ?? accent.ink) : '#FFFFFF';
  const length = Number.isFinite(status.duration) && status.duration > 0 ? status.duration * 1000 : ms;
  const at = status.didJustFinish ? 0 : status.currentTime * 1000;
  const progress = length > 0 ? Math.min(1, at / length) : 0;
  const bars = waveBars(seed, compact ? 24 : 32);

  async function toggle() {
    if (!uri) return;
    if (status.playing) {
      player.pause();
      return;
    }
    // Voice notes are meant to be heard: they play even with the iPhone's silent switch on.
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', allowsRecording: false }).catch(() => undefined);
    if (status.didJustFinish || (length > 0 && at >= length - 50)) await player.seekTo(0);
    player.play();
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], minWidth: compact ? 200 : 240 }}>
      <Tap
        onPress={toggle}
        disabled={!uri}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? t('voice.pause') : t('voice.play', { length: formatDuration(ms) })}
        style={{ width: compact ? 40 : 48, height: compact ? 40 : 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: color }}
        testID="voice-play"
      >
        {!uri ? <ActivityIndicator color={glyph} /> : status.playing ? <Pause size={20} color={glyph} fill={glyph} /> : <Play size={20} color={glyph} fill={glyph} style={{ marginStart: 2 }} />}
      </Tap>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', height: compact ? 26 : 32, gap: 2 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {bars.map((h, i) => (
            <View key={i} style={{ flex: 1, height: `${h * 100}%`, borderRadius: 2, backgroundColor: i / bars.length < progress ? color : track }} />
          ))}
        </View>
        <Text variant="caption" tone={onColor ? undefined : 'subtle'} color={onColor ? 'rgba(255,255,255,0.85)' : undefined}>
          {status.playing || at > 0 ? `${formatDuration(at)} / ${formatDuration(length)}` : formatDuration(length)}
        </Text>
      </View>
    </View>
  );
}

/** A voice note kept in storage: resolves its path, then plays it. */
export function StoredVoice({ path, ms, tint, compact, onColor }: { path: string; ms: number; tint?: string; compact?: boolean; onColor?: boolean }) {
  const { t } = useTranslation();
  const { uri, error } = useMediaUri(path);
  if (error)
    return (
      <Text variant="caption" tone="subtle">
        {t('voice.unavailable')}
      </Text>
    );
  return <VoicePlayer uri={uri} ms={ms} seed={path} tint={tint} compact={compact} onColor={onColor} />;
}

function Pulse({ active }: { active: boolean }) {
  const reduced = useReducedMotion();
  const s = useSharedValue(1);
  useEffect(() => {
    s.value = active && !reduced ? withRepeat(withTiming(1.35, { duration: 900 }), -1, true) : withTiming(1);
  }, [active, reduced, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }], opacity: 2 - s.value }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: 112, height: 112, borderRadius: 56, backgroundColor: '#C2416F33' }, style]} />;
}

/** Records a voice note (up to three minutes), lets the person listen, then hands it over. */
export function VoiceRecorder({ onDone, doneLabel }: { onDone: (rec: Recording) => void; doneLabel?: string }) {
  const { t } = useTranslation();
  const { dark } = useTheme();
  const recorder = useAudioRecorder(PRESET);
  const state = useAudioRecorderState(recorder, 200);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'recording' | 'done'>('idle');
  const [denied, setDenied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rec, setRec] = useState<Recording | null>(null);
  const last = useRef(0);
  if (state.isRecording) last.current = state.durationMillis;

  async function start() {
    setFailed(false);
    setPhase('starting');
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setDenied(true);
        setPhase('idle');
        return;
      }
      setDenied(false);
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      last.current = 0;
      recorder.record({ forDuration: MAX_VOICE_SECONDS });
      setPhase('recording');
    } catch {
      setFailed(true);
      setPhase('idle');
    }
  }

  async function finish() {
    try {
      if (recorder.isRecording) await recorder.stop();
    } catch {
      // the recording may already have stopped at its limit
    }
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined);
    const uri = recorder.uri;
    const ms = Math.min(MAX_VOICE_SECONDS * 1000, Math.max(last.current, state.durationMillis));
    if (!uri || ms < 500) {
      setPhase('idle');
      return;
    }
    setRec({ uri, ms });
    setPhase('done');
  }

  // The recorder stops by itself at three minutes.
  useEffect(() => {
    if (phase === 'recording' && !state.isRecording && last.current > 0) void finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, state.isRecording]);

  if (phase === 'done' && rec) {
    return (
      <View style={{ gap: space[4] }}>
        <VoicePlayer uri={rec.uri} ms={rec.ms} seed={rec.uri} />
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          <Button
            label={t('voice.again')}
            icon={RotateCcw}
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() => {
              setRec(null);
              setPhase('idle');
            }}
          />
          <Button label={doneLabel ?? t('voice.use')} style={{ flex: 1 }} onPress={() => onDone(rec)} testID="voice-use" />
        </View>
      </View>
    );
  }

  const recording = phase === 'recording';
  return (
    <View style={{ alignItems: 'center', gap: space[4], paddingVertical: space[2] }}>
      <View style={{ width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
        <Pulse active={recording} />
        <Tap
          onPress={recording ? finish : start}
          disabled={phase === 'starting'}
          haptic="medium"
          accessibilityRole="button"
          accessibilityLabel={recording ? t('voice.stop') : t('voice.record')}
          style={{ width: 88, height: 88, borderRadius: 44, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}
          testID={recording ? 'voice-stop' : 'voice-record'}
        >
          <LinearGradient colors={dark ? gradients.loveDark : gradients.love} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }} />
          {phase === 'starting' ? <ActivityIndicator color="#FFFFFF" /> : recording ? <Square size={30} color="#FFFFFF" fill="#FFFFFF" /> : <Mic size={36} color="#FFFFFF" />}
        </Tap>
      </View>
      <Text variant="headline" align="center" accessibilityLiveRegion="polite">
        {recording ? `${formatDuration(state.durationMillis)} / ${formatDuration(MAX_VOICE_SECONDS * 1000)}` : t('voice.tapToRecord')}
      </Text>
      <Text variant="caption" tone={denied || failed ? 'danger' : 'subtle'} align="center" style={{ maxWidth: 320 }}>
        {denied ? t('voice.micDenied') : failed ? t('voice.failed') : recording ? t('voice.tapToStop') : t('voice.hint')}
      </Text>
    </View>
  );
}

/** Small pill shown where a recorded note is attached before sending. */
export function VoiceChip({ rec, onRemove }: { rec: Recording; onRemove: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={{ gap: space[2], padding: space[3], borderRadius: radius.lg, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border }}>
      <VoicePlayer uri={rec.uri} ms={rec.ms} seed={rec.uri} compact />
      <Button label={t('voice.remove')} variant="ghost" size="sm" onPress={onRemove} />
    </View>
  );
}
