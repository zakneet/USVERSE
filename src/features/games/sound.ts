import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { create } from 'zustand';

const KEY = 'usverse.gameSounds';
const SOURCES = { pop: require('../../../assets/sounds/pop.wav'), reveal: require('../../../assets/sounds/reveal.wav'), win: require('../../../assets/sounds/win.wav') };
export type Cue = keyof typeof SOURCES;

const MUSIC_KEY = 'usverse.gameMusic';

/** Game sounds and the music of the 3D world are on by default, stored on this device only. */
export const useGameSounds = create<{ on: boolean; music: boolean; set: (on: boolean) => void; setMusic: (on: boolean) => void }>((set) => ({
  on: true,
  music: true,
  set: (on) => {
    set({ on });
    void AsyncStorage.setItem(KEY, on ? '1' : '0');
  },
  setMusic: (music) => {
    set({ music });
    void AsyncStorage.setItem(MUSIC_KEY, music ? '1' : '0');
  },
}));
void AsyncStorage.getItem(KEY).then((v) => {
  if (v === '0') useGameSounds.setState({ on: false });
});
void AsyncStorage.getItem(MUSIC_KEY).then((v) => {
  if (v === '0') useGameSounds.setState({ music: false });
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
