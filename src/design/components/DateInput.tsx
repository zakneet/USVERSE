import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { space } from '../tokens';
import { Field } from './Field';
import { Text } from './Text';

const pad = (n: number) => String(n).padStart(2, '0');

export function isValidDate(y: number, m: number, d: number) {
  if (!y || !m || !d || y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Calendar date entry (day / month / year) that follows the locale order and
 * produces a time-zone-free YYYY-MM-DD.
 */
export function DateInput({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  const { t, i18n } = useTranslation();
  const [y0, m0, d0] = (value ?? '').split('-');
  const [d, setD] = useState(d0 ?? '');
  const [m, setM] = useState(m0 ?? '');
  const [y, setY] = useState(y0 ?? '');
  useEffect(() => {
    const yy = parseInt(y, 10);
    const mm = parseInt(m, 10);
    const dd = parseInt(d, 10);
    onChange(isValidDate(yy, mm, dd) ? `${yy}-${pad(mm)}-${pad(dd)}` : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, m, y]);
  const monthFirst = i18n.language === 'en-US';
  const day = <Field key="d" label={t('date.day')} value={d} onChangeText={(v) => setD(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" maxLength={2} style={{ textAlign: 'center' }} />;
  const month = (
    <Field key="m" label={t('date.month')} value={m} onChangeText={(v) => setM(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" maxLength={2} style={{ textAlign: 'center' }} />
  );
  const year = <Field key="y" label={t('date.year')} value={y} onChangeText={(v) => setY(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" maxLength={4} style={{ textAlign: 'center' }} />;
  const parts = monthFirst ? [month, day, year] : [day, month, year];
  const filled = d && m && y.length === 4;
  return (
    <View style={{ gap: space[2] }}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        {parts.map((p, i) => (
          <View key={i} style={{ flex: i === 2 ? 1.4 : 1 }}>
            {p}
          </View>
        ))}
      </View>
      {filled && !isValidDate(parseInt(y, 10), parseInt(m, 10), parseInt(d, 10)) ? (
        <Text variant="caption" tone="danger">
          {t('date.invalid')}
        </Text>
      ) : null}
    </View>
  );
}
