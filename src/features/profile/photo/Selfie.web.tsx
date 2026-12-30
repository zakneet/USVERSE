import { X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Ellipse, Path } from 'react-native-svg';
import { haptic, IconButton, Tap, Text } from '@/design/components';
import { space } from '@/design/tokens';
import type { Hint } from './measure';
import { watch } from './reader';
import type { SelfieProps } from './Selfie';

export const canFilm = () => typeof navigator.mediaDevices?.getUserMedia === 'function';

/** Good looks in a row before the picture takes itself. */
const STEADY = 4;
/** Longest side of the small picture the hints are made from. */
const SMALL = 420;
const GOOD = '#5FE3B0';

/**
 * The front camera with a place for the face. It says what to change and takes
 * the picture by itself once the face is well placed. Nothing leaves this
 * component but that one picture, which lives in memory only.
 */
export function Selfie({ onShot, onClose, onBlocked }: SelfieProps) {
  const { t } = useTranslation();
  const { width: w, height: h } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const video = useRef<HTMLVideoElement>(null);
  const [live, setLive] = useState(false);
  const [hint, setHint] = useState<Hint | 'wait'>('wait');
  const [good, setGood] = useState(0);
  const lying = w > h;
  // Lying down, the words and the button have their own side: the camera keeps the rest, with the face in its middle.
  const view = lying ? w * 0.68 : w;
  const rx = Math.min(view * 0.36, h * (lying ? 0.31 : 0.235));
  const oval = { x: view / 2, y: lying ? h / 2 : h * 0.42, rx, ry: rx * 1.36 };
  /** What the loop below needs to know, whenever it looks. */
  const now = useRef({ w: view, h, oval, onShot, onBlocked, done: false });
  useEffect(() => {
    now.current = { ...now.current, w: view, h, oval, onShot, onBlocked };
  });

  /** What is on screen, not mirrored, at most `side` pixels long. */
  const frame = (side: number) => {
    const v = video.current;
    if (!v?.videoWidth) return null;
    const s = now.current;
    const cover = Math.max(s.w / v.videoWidth, s.h / v.videoHeight);
    const [cw, ch] = [s.w / cover, s.h / cover];
    const k = Math.min(1, side / Math.max(cw, ch));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(cw * k);
    canvas.height = Math.round(ch * k);
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    c.imageSmoothingQuality = 'high';
    c.drawImage(v, (v.videoWidth - cw) / 2, (v.videoHeight - ch) / 2, cw, ch, 0, 0, canvas.width, canvas.height);
    return canvas;
  };

  const shoot = () => {
    if (now.current.done) return;
    const photo = frame(1400);
    if (!photo) return;
    now.current.done = true;
    haptic('success');
    now.current.onShot(photo);
  };

  useEffect(() => {
    let gone = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    async function run() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } } });
      } catch (e) {
        if (!gone) now.current.onBlocked((e as Error)?.name === 'NotAllowedError' ? 'denied' : 'absent');
        return;
      }
      if (gone || !video.current) return stop();
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      if (gone) return;
      setLive(true);
      // Without the reader there are no hints, but the button still takes the picture.
      const see = await watch().catch(() => null);
      let row = 0;
      const step = () => {
        if (gone || !see || now.current.done) return;
        const small = frame(SMALL);
        if (small) {
          const { oval: o, w: vw } = now.current;
          const k = small.width / vw;
          // The canvas is not mirrored, the screen is.
          const next = see(small, { x: small.width - o.x * k, y: o.y * k, rx: o.rx * k, ry: o.ry * k });
          row = next === 'hold' ? row + 1 : 0;
          setHint(next);
          setGood(row);
          if (row >= STEADY) return shoot();
        }
        timer = setTimeout(step, 220);
      };
      step();
    }
    void run();
    return () => {
      gone = true;
      clearTimeout(timer);
      stop();
    };
    // The camera starts once and is stopped when this closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const round = 2 * Math.PI * Math.sqrt((oval.rx ** 2 + oval.ry ** 2) / 2);
  const hole = `M0 0H${view}V${h}H0ZM${oval.x - oval.rx} ${oval.y}a${oval.rx} ${oval.ry} 0 1 0 ${oval.rx * 2} 0a${oval.rx} ${oval.ry} 0 1 0 ${-oval.rx * 2} 0Z`;

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#120C1F' }} accessibilityViewIsModal testID="selfie">
        <View style={{ position: 'absolute', top: 0, start: 0, width: view, height: h }}>
          <video
            ref={video}
            playsInline
            muted
            autoPlay
            aria-hidden
            style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)', opacity: live ? 1 : 0, transition: 'opacity .3s' }}
          />
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Svg width={view} height={h}>
              <Path d={hole} fillRule="evenodd" fill="#120C1F" fillOpacity={0.58} />
              <Ellipse cx={oval.x} cy={oval.y} rx={oval.rx} ry={oval.ry} fill="none" stroke="#FFFFFF" strokeOpacity={0.9} strokeWidth={3} />
              {good ? (
                <Ellipse
                  cx={oval.x}
                  cy={oval.y}
                  rx={oval.rx}
                  ry={oval.ry}
                  fill="none"
                  stroke={GOOD}
                  strokeWidth={6}
                  strokeLinecap="round"
                  strokeDasharray={[round * Math.min(1, good / STEADY), round * 2]}
                />
              ) : null}
            </Svg>
          </View>
        </View>
        <View style={{ position: 'absolute', top: Math.max(insets.top, space[3]), start: Math.max(insets.left, space[3]) }}>
          <IconButton icon={X} label={t('common.close')} onPress={onClose} />
        </View>
        <View
          style={
            lying
              ? { position: 'absolute', top: 0, bottom: 0, end: Math.max(insets.right, space[4]), start: view + space[4], alignItems: 'center', justifyContent: 'center', gap: space[5] }
              : { position: 'absolute', start: space[5], end: space[5], top: oval.y + oval.ry, bottom: Math.max(insets.bottom, space[4]), alignItems: 'center', justifyContent: 'space-evenly' }
          }
        >
          <View style={{ gap: space[1], alignItems: 'center' }}>
            <Text variant="title" color="#FFFFFF" align="center" accessibilityLiveRegion="polite" testID="selfie-hint">
              {t(`avatarMaker.camera.${hint}`)}
            </Text>
            {hint === 'wait' ? (
              <Text variant="caption" color="#FFFFFF" align="center">
                {t('avatarMaker.first')}
              </Text>
            ) : null}
          </View>
          <Tap
            onPress={shoot}
            disabled={!live}
            accessibilityLabel={t('avatarMaker.camera.shoot')}
            testID="selfie-shoot"
            style={{ width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: '#FFFFFF', padding: 5, opacity: live ? 1 : 0.4 }}
          >
            <View style={{ flex: 1, borderRadius: 30, backgroundColor: good ? GOOD : '#FFFFFF' }} />
          </Tap>
        </View>
      </View>
    </Modal>
  );
}
