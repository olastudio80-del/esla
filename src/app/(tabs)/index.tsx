import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { MyLocation } from "@/components/LocationCard";
import { LogoMark } from "@/components/Logo";
import { MyReadings } from "@/components/MyReadings";
import { ObserversSummary } from "@/components/Observers";
import { PhoneSetupWarning } from "@/components/PhoneSetupWarning";
import { Appear } from "@/components/motion/Appear";
import { Button, Gap, IconButton } from "@/components/ui/Button";
import { Caption, Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Screen } from "@/components/ui/Screen";
import { StatusPill, StatusText } from "@/components/ui/StatusPill";
import { Txt } from "@/components/ui/Txt";
import type { DoseWithMedication } from "@/db/types";
import { useHealth } from "@/hooks/useHealth";
import { useObservers } from "@/hooks/useObservers";
import { useTodayDoses } from "@/hooks/useTodayDoses";
import { useT } from "@/i18n";
import { doseIsDue, timeOf } from "@/lib/date";
import { useNow } from "@/lib/format";
import { useLabels } from "@/lib/labels";
import { usePrefs } from "@/store/prefs";
import { color, radius, semantic, space } from "@/theme/tokens";

export default function HomeScreen() {
  const { t } = useT();
  const { prefs } = usePrefs();
  const { current, today, progress, loading, failed, reload, act, snooze } =
    useTodayDoses();
  const observers = useObservers();

  return (
    <Screen>
      <TopRow />

      <Appear>
        <View style={{ gap: space(1) }}>
          {/* Запятая только когда за приветствием следует имя. */}
          <Txt variant="bodyLarge" color={color.inkSoft}>
            {prefs.patientName ? `${t("greeting")},` : t("greeting")}
          </Txt>
          {prefs.patientName ? (
            <Txt variant="headline" weight="displayExtra">
              {prefs.patientName}
            </Txt>
          ) : null}
        </View>
      </Appear>

      {/* Запрос «X sizni koʻrmoqchi» — над лекарством: пока он висит, близкий
          ждёт, а не видит никто ничего. Сюда пожилой человек заходит каждый
          день, в настройки — почти никогда. */}
      <ObserversSummary
        state={observers.state}
        onChanged={() => void observers.reload()}
      />

      {/* Телефон запретил то, без чего напоминание не придёт. Пока всё в
          порядке, здесь ничего нет — и обёртки, которая оставила бы пустой
          промежуток, тоже. */}
      <PhoneSetupWarning />

      {loading ? null : (
        <Appear index={1}>
          {current ? (
            <CurrentDoseCard
              dose={current}
              onTaken={() => void act(current, "taken")}
              onSnooze={() => snooze(current)}
            />
          ) : failed ? (
            /* Сбой чтения нельзя показывать словами «лекарств нет»: человек
               только что их добавил, и такая подмена в приложении про
               лекарства опаснее пустого экрана. */
            <DosesFailedCard onRetry={() => void reload()} />
          ) : progress.total > 0 ? (
            <AllDoneCard />
          ) : (
            <NoMedicinesCard />
          )}
        </Appear>
      )}

      {today.length > 0 ? (
        <Appear index={2}>
          <TodayList doses={today} onPressDose={(d) => void act(d, "taken")} />
        </Appear>
      ) : null}

      {/* Место — под лекарствами: главное на экране — приём, и строка
          «показывать, где я» не должна его отодвигать. Без Appear: пока
          место не включено или ещё не проверено, здесь может не быть ничего,
          а пустая обёртка оставила бы на экране лишний промежуток. */}
      <MyLocation observers={observers.state} />

      <Appear index={3}>
        <AssistantRow />
      </Appear>
    </Screen>
  );
}

/**
 * Логотип слева, состояние браслета справа — как в макете телефона из деки.
 *
 * Плашка подключённого браслета открывает «Mening koʻrsatkichlarim»: раньше
 * она вела в настройки, и своих показателей человек не видел нигде — только
 * его близкие. Неподключённая ведёт туда же, куда и вела: в настройки, где
 * браслет подключают.
 *
 * При крупном тексте плашка переходит на свою строку, под логотип, а
 * надпись в ней переносится по словам: раньше строка просто уезжала за
 * правый край вместе со стрелкой — единственным знаком, что это кнопка.
 */
function TopRow() {
  const { t } = useT();
  const bracelet = useHealth();
  // Доступ выдан — плашка ведёт к показателям, даже пустым: там же и
  // подсказка, как включить передачу. «Подключён» пишем, только когда
  // пришло то, что меряет браслет, а не одни шаги телефона.
  const ready = bracelet.state === "ready";
  const connected = ready && bracelet.fromBracelet;
  const pillText = connected
    ? t("braceletConnected")
    : ready
      ? t("braceletNoData")
      : t("braceletOff");
  const [readingsOpen, setReadingsOpen] = useState(false);

  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space(2),
      }}
    >
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: space(2) }}
      >
        <LogoMark size={34} />
        <Txt variant="subtitle" weight="logo" color={color.plum}>
          esla
        </Txt>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={ready ? `${pillText}. ${t("myData")}` : pillText}
        onPress={() =>
          ready ? setReadingsOpen(true) : router.push("/settings")
        }
        style={{
          flexDirection: "row",
          alignItems: "center",
          flexShrink: 1,
          gap: space(2),
          paddingHorizontal: space(3),
          paddingVertical: space(2),
          borderRadius: radius.pill,
          backgroundColor: connected
            ? color.sageSoft
            : ready
              ? color.peachSoft
              : color.card,
        }}
      >
        <Icon
          name="watch"
          size={18}
          color={connected ? color.sageDeep : ready ? color.ink : color.inkSoft}
          strokeWidth={2.2}
        />
        <Txt
          variant="caption"
          weight="semibold"
          color={connected ? color.sageDeep : ready ? color.ink : color.inkSoft}
          style={{ flexShrink: 1 }}
        >
          {pillText}
        </Txt>
        {/* Стрелка — знак, что за плашкой что-то есть: без неё она читалась
            как надпись, а не как кнопка. */}
        {ready ? (
          <Icon
            name="right"
            size={16}
            color={connected ? color.sageDeep : color.ink}
            strokeWidth={2.2}
          />
        ) : null}
      </Pressable>

      {/* Настройки — прямо с главного экрана: раньше дорога к ним шла через
          вкладку лекарств, и её не находили. */}
      <IconButton
        name="settings"
        label={t("settings")}
        onPress={() => router.push("/settings")}
      />

      {/* Окно не зависит от connected: если после «Yangilash» браслет не
          отдал ничего, оно не должно захлопнуться у человека перед глазами. */}
      {/* А вот от состояния зависит: если доступ к данным забрали, пока
          окно открыто, оно закрывается — иначе все строки показали бы
          «данных нет», хотя правда в том, что читать больше не разрешено.
          Плашка при этом снова ведёт в настройки, где браслет подключают. */}
      {readingsOpen && bracelet.state === "ready" ? (
        <MyReadings
          snapshot={bracelet.snapshot}
          missing={bracelet.missing}
          failed={bracelet.failed}
          onRefresh={bracelet.refresh}
          onRequestMore={bracelet.requestMore}
          fromBracelet={bracelet.fromBracelet}
          sources={bracelet.sources}
          onOpenSettings={() => void bracelet.openSettings()}
          onClose={() => setReadingsOpen(false)}
        />
      ) : null}
    </View>
  );
}

/**
 * Главная карточка: одно действие на экране — «Ichdim». Всё остальное
 * второстепенно, поэтому кнопка самая крупная и единственная заметная.
 */
function CurrentDoseCard({
  dose,
  onTaken,
  onSnooze,
}: {
  dose: DoseWithMedication;
  onTaken: () => void;
  /** Отвечает, встало ли напоминание в планировщик. */
  onSnooze: () => Promise<boolean>;
}) {
  const { t } = useT();
  const labels = useLabels();
  // «Напоминание отправлено» — это утверждение о планировщике, и ставить
  // его раньше ответа планировщика нельзя.
  const [snooze, setSnooze] = useState<"idle" | "saving" | "sent" | "failed">(
    "idle",
  );
  const details = labels.doseDetails(dose.form, dose.meal);
  const missed = dose.status === "missed";
  // Раньше чем за полчаса до приёма карточка не зовёт пить: «Keyingi dori»,
  // спокойный фон, без «напомнить через 10 минут». Отметить «Ichdim» можно и
  // заранее — человек мог принять утреннее лекарство пораньше.
  const now = useNow();
  const due = missed || doseIsDue(dose.planned_at, now);

  return (
    <Card
      tint={missed ? color.peachSoft : due ? semantic.doseNow : color.card}
      raised={due}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        {/* О пропущенном приёме «сейчас время лекарства» рядом с плашкой
            «пропущено» читалось как противоречие. */}
        <Caption>
          {t(missed ? "doseMissedCaption" : due ? "doseNowCaption" : "doseNextCaption")}
        </Caption>
        {missed ? (
          <StatusPill status="missed" />
        ) : (
          /* Кружок-подложка под часами: в макете это не просто значок, а
             метка времени, и светлый круг отделяет её от розовой карточки. */
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: color.card,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="watch" size={22} color={color.ink} />
          </View>
        )}
      </View>

      <Txt
        variant="display"
        weight="displayExtra"
        style={{ marginTop: space(2) }}
      >
        {timeOf(dose.planned_at)}
      </Txt>

      <Txt variant="subtitle" weight="bold" style={{ marginTop: space(1) }}>
        {dose.name}
        {dose.dosage ? ` ${dose.dosage}` : ""}
      </Txt>
      {details ? (
        <Txt
          variant="body"
          color={color.inkSoft}
          style={{ marginTop: space(1) }}
        >
          {details}
        </Txt>
      ) : null}

      <Gap size={4} />
      {due ? (
        <Button label={t("doseTaken")} icon="check" onPress={onTaken} large />
      ) : (
        <Button
          label={t("doseTaken")}
          icon="check"
          variant="soft"
          onPress={onTaken}
        />
      )}

      {due ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (snooze === "saving" || snooze === "sent") return;
            setSnooze("saving");
            onSnooze()
              .then((ok) => setSnooze(ok ? "sent" : "failed"))
              .catch(() => setSnooze("failed"));
          }}
          // После неудачи нажать можно снова: пробовать человек будет здесь же.
          disabled={snooze === "saving" || snooze === "sent"}
          style={{
            alignSelf: "center",
            paddingVertical: space(3),
            paddingHorizontal: space(4),
          }}
        >
          <Txt
            variant="caption"
            weight="semibold"
            color={snooze === "failed" ? color.roseText : color.inkSoft}
          >
            {snooze === "sent"
              ? t("reminderSent")
              : snooze === "failed"
                ? t("snoozeFailed")
                : t("doseSnooze")}
          </Txt>
        </Pressable>
      ) : null}
    </Card>
  );
}

/** Все дозы приняты: похвала, а не пустой экран. */
function AllDoneCard() {
  const { t } = useT();
  return (
    <Card tint={color.sageSoft}>
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: space(3) }}
      >
        <Icon name="check" size={30} color={color.sageDeep} strokeWidth={2.6} />
        <Txt
          variant="bodyLarge"
          weight="semibold"
          color={color.sageDeep}
          style={{ flex: 1 }}
        >
          {t("allDosesDone")}
        </Txt>
      </View>
    </Card>
  );
}

/** Лекарств нет вовсе — объясняем, что делать, и даём одну кнопку. */
function NoMedicinesCard() {
  const { t } = useT();
  return (
    <Card>
      <Txt variant="subtitle" weight="display">
        {t("noMedicines")}
      </Txt>
      <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
        {t("noMedicinesHint")}
      </Txt>
      <Gap size={4} />
      <Button
        label={t("addMedicine")}
        icon="plus"
        onPress={() => router.push("/medicine/add")}
        large
      />
    </Card>
  );
}

/** Дозы не прочитались. Главное — не сказать, что лекарств нет. */
function DosesFailedCard({ onRetry }: { onRetry: () => void }) {
  const { t } = useT();
  return (
    <Card tint={color.peachSoft}>
      <Txt variant="subtitle" weight="display">
        {t("dosesFailed")}
      </Txt>
      <Txt variant="body" color={color.inkSoft} style={{ marginTop: space(2) }}>
        {t("dosesFailedHint")}
      </Txt>
      <Gap size={4} />
      <Button label={t("retry")} onPress={onRetry} large />
    </Card>
  );
}

/** Список доз на день: время, название, статус. Нажатие отмечает приём. */
function TodayList({
  doses,
  onPressDose,
}: {
  doses: DoseWithMedication[];
  onPressDose: (dose: DoseWithMedication) => void;
}) {
  const { t } = useT();
  return (
    <View style={{ gap: space(2) }}>
      <Caption>{t("todayDoses")}</Caption>
      {doses.map((dose) => {
        const done = dose.status === "taken" || dose.status === "skipped";
        return (
          <Pressable
            key={dose.id}
            accessibilityRole="button"
            accessibilityLabel={`${timeOf(dose.planned_at)} ${dose.name}`}
            onPress={() => !done && onPressDose(dose)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: space(3),
              padding: space(4),
              borderRadius: radius.lg,
              backgroundColor: color.card,
              opacity: pressed && !done ? 0.85 : 1,
            })}
          >
            {/* Без фиксированной ширины: на крупном шрифте «14:00» в неё не влезает. */}
            <Txt variant="bodyLarge" weight="display">
              {timeOf(dose.planned_at)}
            </Txt>
            <View style={{ flex: 1 }}>
              {/* Две строки: длинные названия на крупном шрифте не обрезаются. */}
              <Txt weight="semibold" numberOfLines={2}>
                {dose.name}
              </Txt>
              {dose.dosage ? (
                <Txt variant="caption" color={color.inkSoft}>
                  {dose.dosage}
                </Txt>
              ) : null}
              {/* Статус — строкой под названием: плашка справа забирала у
                  названия половину строки, и оно рвалось посреди слова. */}
              <StatusText status={dose.status} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Вход в голосового помощника: крупная цель нажатия, подпись словами. */
function AssistantRow() {
  const { t } = useT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("talkToAssistant")}
      onPress={() => router.push("/assistant")}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: space(3),
        padding: space(3),
        paddingRight: space(5),
        borderRadius: radius.pill,
        backgroundColor: semantic.assistant,
        opacity: pressed ? 0.9 : 1,
      })}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          backgroundColor: color.card,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="mic" size={24} color={color.ink} />
      </View>
      <Txt variant="bodyLarge" weight="bold" style={{ flex: 1 }}>
        {t("talkToAssistant")}
      </Txt>
    </Pressable>
  );
}
