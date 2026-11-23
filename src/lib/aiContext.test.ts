import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { medicinesForAi, recentLines, worthSaving, type AiLine } from './aiContext';

const talk = (count: number): AiLine[] =>
  Array.from({ length: count }, (_, i) => ({
    role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
    text: `реплика ${i}`,
  }));

describe('recentLines', () => {
  it('короткий разговор уходит целиком', () => {
    const lines = talk(5);
    assert.equal(recentLines(lines, 40), lines);
  });

  it('длинный обрезается с начала и начинается со слов человека', () => {
    // 51 реплика: последняя — человека. Хвост из 40 начался бы с помощника.
    const lines = talk(51);
    const recent = recentLines(lines, 40);
    assert.equal(recent[0].role, 'user');
    assert.equal(recent[recent.length - 1].text, 'реплика 50');
    assert.equal(recent.length, 39);
  });

  it('хвост, начавшийся со слов человека, не трогается', () => {
    const recent = recentLines(talk(51), 41);
    assert.equal(recent.length, 41);
    assert.equal(recent[0].role, 'user');
  });
});

describe('medicinesForAi', () => {
  it('отдаёт название, дозировку и время, и ничего лишнего', () => {
    const [med] = medicinesForAi([
      {
        name: 'Метформин',
        dosage: '500 мг',
        form: 'таблетки',
        meal: 'after',
        times: [
          { hour: 9, minute: 0 },
          { hour: 20, minute: 55 },
        ],
        // Лишние поля строки из базы наружу не попадают.
        ...({ note: 'личная заметка', id: 7 } as object),
      },
    ]);
    assert.deepEqual(med, {
      name: 'Метформин',
      dose: '500 мг',
      form: 'таблетки',
      meal: 'after',
      times: ['09:00', '20:55'],
    });
  });
});

describe('worthSaving', () => {
  it('разговор ни о чём в историю болезни не пишется', () => {
    assert.equal(worthSaving({ alarm: false, note: '  ', symptoms: [] }), false);
  });

  it('заметка, симптом или тревога — пишется', () => {
    assert.equal(worthSaving({ alarm: false, note: 'Болит голова.', symptoms: [] }), true);
    assert.equal(worthSaving({ alarm: false, note: '', symptoms: ['headache'] }), true);
    assert.equal(worthSaving({ alarm: true, note: '', symptoms: [] }), true);
  });
});
