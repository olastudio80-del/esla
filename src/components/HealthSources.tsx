import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Txt } from '@/components/ui/Txt';
import { health } from '@/features/health';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n';
import { allSources, verdict, type SourceReport, type Verdict } from '@/lib/healthDiagnosis';
import { sourceName } from '@/lib/healthSources';
import { color, space } from '@/theme/tokens';

/**
 * «Что лежит в Health Connect» — когда от браслета ничего не пришло.
 *
 * Пустой экран показателей не говорит, где обрыв: браслет не отдал данные
 * своему приложению, приложение не пишет в Health Connect или esla не
 * разрешено читать. Здесь по каждому показателю видно, есть ли записи за три
 * дня и какое приложение их написало, а сверху — вывод одной фразой.
 *
 * Показывается только при сбое, как и остальные подсказки.
 */

const FIELD: Record<SourceReport['field'], TKey> = {
  heartRate: 'heartRate',
  steps: 'steps',
  sleepMinutes: 'sleep',
  oxygen: 'oxygen',
};

const VERDICT: Record<Exclude<Verdict, 'ok'>, TKey> = {
  'no-permission': 'sourcesNoPermission',
  empty: 'sourcesEmpty',
  'no-band-app': 'sourcesNoBandApp',
  'band-no-heart': 'sourcesBandNoHeart',
};

/** '2026-12-03T11:20:00' → '03.12 11:20'. */
function shortTime(iso: string): string {
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)} ${iso.slice(11, 16)}`;
}

/** refreshKey меняется после каждого «Обновить» — разбор читается заново. */
export function HealthSources({ refreshKey }: { refreshKey: number }) {
  const { t } = useT();
  const [reports, setReports] = useState<SourceReport[] | null>(null);

  useEffect(() => {
    let alive = true;
    health
      .sources?.()
      .then((next) => {
        if (alive) setReports(next);
      })
      .catch((error) => console.warn('[esla] источники данных не прочитаны', error));
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (!reports) return null;
  const outcome = verdict(reports);
  if (outcome === 'ok') return null;
  const apps = allSources(reports).map(sourceName).join(', ');

  return (
    <Card tint={color.peachSoft}>
      <View style={{ gap: space(2) }}>
        <Txt variant="bodyLarge" weight="bold">
          {t('sourcesTitle')}
        </Txt>
        <Txt variant="body">{t(VERDICT[outcome], { apps })}</Txt>
        <View style={{ gap: space(1), marginTop: space(1) }}>
          {reports.map((report) => (
            <Txt key={report.field} variant="caption" color={color.inkSoft}>
              {`${t(FIELD[report.field])}: `}
              {!report.allowed
                ? t('sourcesRowDenied')
                : report.count === 0
                  ? t('sourcesRowNone')
                  : t('sourcesRowSome', {
                      count: report.count,
                      apps: report.sources.map(sourceName).join(', '),
                      time: report.latestAt ? shortTime(report.latestAt) : '—',
                    })}
            </Txt>
          ))}
        </View>
      </View>
    </Card>
  );
}
