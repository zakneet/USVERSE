import { Maximize, Minimize, RotateCwSquare } from 'lucide-react-native';
import { createContext, type ReactNode, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, ScrollView, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from '@/design/components';
import { useLying } from '@/design/page';
import { space } from '@/design/tokens';
import { canFill, fill, isTouch, useFull } from '@/lib/fullscreen';

type Frame = { /** Title and buttons. */ header: ReactNode; before: ReactNode; after: ReactNode };
const FrameContext = createContext<Frame | null>(null);
/** On a lying phone, gives a game's side column the title and everything around the game. */
export const GameFrame = FrameContext.Provider;

/** Nothing is cut or scrolled inside an upright page: the page itself scrolls. */
const OPEN = { flexGrow: 0, flexShrink: 0, ...(Platform.OS === 'web' ? { overflowX: 'visible', overflowY: 'visible' } : { overflow: 'visible' }) } as ViewStyle;

/**
 * The parts of a game: one under the other on an upright phone; side by side when it lies down,
 * with the board (or the answers) filling the height. The tree stays the same, so turning the phone loses nothing.
 */
export function Split({ top, children, bottom, board }: { top?: ReactNode; children?: ReactNode; bottom?: ReactNode; /** Width of a board; text without it. */ board?: number }) {
  const frame = useContext(FrameContext);
  const lying = !!frame;
  const pane = { gap: space[4], ...(lying ? { flexGrow: 1, paddingVertical: space[2] } : null) };
  return (
    <View style={lying ? { flex: 1, flexDirection: 'row', gap: space[5] } : { gap: space[4] }}>
      {lying || top ? (
        <ScrollView key="side" style={lying ? { flex: board ? 1 : 0.8 } : OPEN} contentContainerStyle={pane} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {frame?.header}
          {frame?.before}
          {top}
          {lying ? bottom : null}
          {frame?.after}
        </ScrollView>
      ) : null}
      <ScrollView
        key="main"
        style={lying ? (board ? { flexGrow: 0, flexShrink: 0, width: board } : { flex: 1 }) : OPEN}
        contentContainerStyle={[pane, lying ? { justifyContent: 'center' } : null, board ? { alignItems: 'center' } : null]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {lying || !bottom ? null : <View style={{ gap: space[4] }}>{bottom}</View>}
    </View>
  );
}

/** A square board: as wide as an upright phone, as high as a lying one. */
export function useBoardWidth(max = 420) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const lying = useLying();
  if (lying) return Math.min(height - insets.top - insets.bottom - space[2] * 2, (width - insets.left - insets.right) * 0.56);
  return Math.min(max, width - insets.left - insets.right - space[5] * 2);
}

/** Lies the game down and fills the phone, where the browser can. */
export function TurnIcon() {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const full = useFull();
  if (!isTouch() || !canFill()) return null;
  const tall = height > width;
  return (
    <IconButton
      icon={full ? Minimize : tall ? RotateCwSquare : Maximize}
      label={t(full ? 'world.turn.leave' : tall ? 'world.turn.lie' : 'world.turn.fill')}
      tone="plain"
      onPress={() => void (full ? fill(false) : fill(true, tall))}
      testID="turn"
    />
  );
}
