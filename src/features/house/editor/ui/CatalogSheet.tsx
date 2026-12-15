import { Search } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, TextInput, View } from 'react-native';
import { Chip, Sheet, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { fonts, radius, space } from '@/design/tokens';
import { CATALOG, CATEGORIES, type Category } from '../../catalog/furniture';
import { Thumb } from './Thumb';

const fold = (s: string) =>
  s
    .toLocaleLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** The furniture & decor library: browse by room or search in any language. */
export function CatalogSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (cat: string) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [cat, setCat] = useState<Category>('living');
  const [q, setQ] = useState('');
  const items = useMemo(() => {
    const query = fold(q.trim());
    if (!query) return CATALOG.filter((c) => c.cat === cat);
    return CATALOG.filter((c) => {
      const hay = fold([t(`house.item.${c.id}`), c.id.replace(/-/g, ' '), t(`house.cat.${c.cat}`), ...(c.keywords ?? [])].join(' '));
      return query.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [q, cat, t]);

  return (
    <Sheet open={open} onClose={onClose} title={t('house.library')} maxHeight="90%">
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[2],
          paddingHorizontal: space[3],
          height: 44,
          borderRadius: radius.pill,
          backgroundColor: colors.surfaceSunken,
        }}
      >
        <Search size={18} color={colors.textMuted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t('house.searchLibrary')}
          placeholderTextColor={colors.textSubtle}
          style={{ flex: 1, color: colors.text, fontFamily: fonts.body, fontSize: 16 }}
          accessibilityLabel={t('house.searchLibrary')}
          testID="catalog-search"
        />
      </View>
      {!q ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
          {CATEGORIES.map((c) => (
            <Chip key={c} label={t(`house.cat.${c}`)} selected={c === cat} onPress={() => setCat(c)} />
          ))}
        </ScrollView>
      ) : null}
      {items.length === 0 ? (
        <Text tone="muted" align="center" style={{ paddingVertical: space[6] }}>
          {t('house.noResults')}
        </Text>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {items.map((c) => (
            <Tap
              key={c.id}
              onPress={() => onPick(c.id)}
              accessibilityLabel={t(`house.item.${c.id}`)}
              testID={`catalog-${c.id}`}
              style={{ width: 104, padding: space[2], borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', gap: 4 }}
            >
              <Thumb cat={c.id} size={76} />
              <Text variant="caption" align="center" numberOfLines={2}>
                {t(`house.item.${c.id}`)}
              </Text>
              <Text variant="caption" tone="subtle" style={{ fontSize: 11 }}>
                {c.size.map((v) => Math.round(v * 100)).join('×')}
              </Text>
            </Tap>
          ))}
        </View>
      )}
    </Sheet>
  );
}
