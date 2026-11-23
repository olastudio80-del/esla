import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildDailyReports, type ReportCheckin } from './dailyReport';
import type { HistoryDay } from './patientStatus';

const headache: ReportCheckin = {
  created_at: '2026-12-02T08:10:00',
  feeling: 'ok',
  symptoms: ['headache'],
  details: [
    { symptom: 'headache', question: 'where', answer: 'nape' },
    { symptom: null, question: 'since', answer: 'today' },
  ],
  severity: 3,
  note: null,
  alarm: false,
};

const doses: HistoryDay[] = [
  {
    date: '2026-12-02',
    doses: [
      { id: '1', plannedAt: '2026-12-02T09:00:00', name: 'А', dosage: null, status: 'taken' },
      { id: '2', plannedAt: '2026-12-02T14:00:00', name: 'Б', dosage: null, status: 'missed' },
      { id: '3', plannedAt: '2026-12-02T21:00:00', name: 'В', dosage: null, status: 'planned' },
    ],
  },
];

describe('ежедневный отчёт', () => {
  it('жалоба с подробностями и приём лекарств в одной карточке дня', () => {
    const [report] = buildDailyReports([headache], doses, 'ru');
    assert.equal(report.date, '2026-12-02');
    assert.equal(report.feeling, 'ok');
    assert.equal(
      report.complaints[0].text,
      'Головная боль: в области затылка. Беспокоит с сегодняшнего дня. Выраженность: 3 из 5',
    );
    assert.equal(report.complaints[0].time, '08:10');
    // Ещё не наступивший приём в счёт не идёт.
    assert.deepEqual([report.dosesTaken, report.dosesTotal], [1, 2]);
  });

  it('самочувствие дня — худшее из отмеченных', () => {
    const evening: ReportCheckin = { ...headache, created_at: '2026-12-02T20:00:00', feeling: 'bad' };
    const morning: ReportCheckin = {
      ...headache,
      created_at: '2026-12-02T07:00:00',
      feeling: 'good',
      symptoms: [],
      details: [],
      severity: null,
    };
    const [report] = buildDailyReports([evening, morning], [], 'ru');
    assert.equal(report.feeling, 'bad');
    assert.equal(report.fineChecks, 1);
    // Жалобы идут по времени, «хорошо» без жалоб в них не попадает.
    assert.equal(report.complaints.length, 1);
  });

  it('свободный рассказ человека дописывается к заметке', () => {
    const [report] = buildDailyReports([{ ...headache, note: 'после бани' }], [], 'ru');
    assert.ok(report.complaints[0].text.endsWith('после бани'));
  });

  it('у записи из разговора с ИИ в отчёте только заметка модели, без повтора', () => {
    const ai: ReportCheckin = {
      ...headache,
      details: [],
      source: 'ai',
      note: 'Жалуется на головную боль в области затылка с утра, выраженность 3 из 5.',
    };
    const [report] = buildDailyReports([ai], [], 'ru');
    assert.equal(report.complaints[0].text, ai.note);
  });

  it('тревожный симптом из разговора с ИИ всё равно назван по списку', () => {
    const ai: ReportCheckin = {
      ...headache,
      symptoms: ['chest-pain'],
      details: [],
      severity: null,
      alarm: true,
      source: 'ai',
      note: 'Жалуется на боль в груди.',
    };
    const [report] = buildDailyReports([ai], [], 'ru');
    assert.ok(report.complaints[0].text.startsWith('Боль в груди'));
  });

  it('дни идут от сегодняшнего к прошлым, пустые пропускаются', () => {
    const old: ReportCheckin = { ...headache, created_at: '2026-11-30T10:00:00' };
    const reports = buildDailyReports(
      [old, headache],
      [{ date: '2026-12-01', doses: [] }],
      'ru',
    );
    assert.deepEqual(
      reports.map((report) => report.date),
      ['2026-12-02', '2026-11-30'],
    );
  });

  it('тревожный симптом помечает день', () => {
    const alarm: ReportCheckin = {
      ...headache,
      symptoms: ['chest-pain'],
      details: [],
      severity: null,
      alarm: true,
      feeling: 'bad',
    };
    const [report] = buildDailyReports([alarm], [], 'ru');
    assert.equal(report.alarm, true);
    assert.equal(report.complaints[0].text, 'Боль в груди');
  });
});
