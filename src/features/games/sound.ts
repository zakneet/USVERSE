import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { create } from 'zustand';

const KEY = 'usverse.gameSounds';
const SOURCES = { pop: require('../../../assets/sounds/pop.wav'), reveal: require('../../../assets/sounds/reveal.wav'), win: require('../../../assets/sounds/win.wav') };
export type Cue = keyof typeof SOURCES;

/** Game sounds are on by default, stored on this device only. */
export const useGameSounds = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: true,
  set: (on) => {
    set({ on });
    void AsyncStorage.setItem(KEY, on ? '1' : '0');
  },
}));
void AsyncStorage.getItem(KEY).then((v) => {
  if (v === '0') useGameSounds.setState({ on: false });
});

const players: Partial<Record<Cue, AudioPlayer>> = {};
let modeSet = false;

/** Plays a short chime; never stops music the person is already listening to, and stays quiet on silent mode. */
export function playCue(cue: Cue) {
  if (!useGameSounds.getState().on) return;
  try {
    if (!modeSet) {
      modeSet = true;
      void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    }
    const p = (players[cue] ??= createAudioPlayer(SOURCES[cue]));
    p.volume = 0.6;
    void p.seekTo(0).then(() => p.play());
  } catch {
    // sound is a nicety: never break the game for it
  }
}
