import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { followUpSteps } from '../data/followups';

import { checkinNote, checkinNoteLines } from './checkinNote';

describe('заметка о самочувствии', () => {
  it('голова → затылок → с сегодняшнего дня: фраза для врача', () => {
    const note = checkinNote(
      {
        symptoms: ['headache'],
        details: [
          { symptom: 'headache', question: 'where', answer: 'nape' },
          { symptom: null, question: 'since', answer: 'today' },
        ],
        severity: 3,
      },
      'ru',
    );
    assert.equal(
      note,
      'Головная боль: в области затылка. Беспокоит с сегодняшнего дня. Выраженность: 3 из 5',
    );
  });

  it('та же запись читается по-узбекски', () => {
    const lines = checkinNoteLines(
      {
        symptoms: ['headache'],
        details: [
          { symptom: 'headache', question: 'where', answer: 'nape' },
          { symptom: null, question: 'since', answer: 'yesterday' },
        ],
      },
      'uz',
    );
    assert.deepEqual(lines, ['Bosh ogʻrigʻi: ensa sohasida', 'Kechadan beri bezovta qilmoqda']);
  });

  it('несколько симптомов — каждый своей строкой со своими уточнениями', () => {
    const lines = checkinNoteLines(
      {
        symptoms: ['rash', 'weakness'],
        details: [
          { symptom: 'rash', question: 'where', answer: 'arms' },
          { symptom: 'rash', question: 'itch', answer: 'yes' },
        ],
      },
      'ru',
    );
    assert.deepEqual(lines, ['Сыпь: на руках, зудит', 'Слабость']);
  });

  it('старая запись без уточнений остаётся просто названием симптома', () => {
    assert.equal(checkinNote({ symptoms: ['nausea'], details: null }, 'ru'), 'Тошнота');
  });

  it('неизвестный ответ не ломает заметку', () => {
    const note = checkinNote(
      { symptoms: ['headache'], details: [{ symptom: 'headache', question: 'where', answer: '???' }] },
      'ru',
    );
    assert.equal(note, 'Головная боль');
  });
});

describe('очередь уточняющих вопросов', () => {
  it('свои вопросы симптома, потом общий «с какого времени»', () => {
    const steps = followUpSteps(['headache']);
    assert.deepEqual(
      steps.map((step) => [step.symptom, step.question.id]),
      [
        ['headache', 'where'],
        [null, 'since'],
      ],
    );
  });

  it('«с какого времени» спрашивается один раз на весь опрос', () => {
    const steps = followUpSteps(['headache', 'rash', 'weakness']);
    assert.equal(steps.filter((step) => step.question.id === 'since').length, 1);
    assert.equal(steps.length, 4);
  });

  it('без симптомов уточнять нечего', () => {
    assert.deepEqual(followUpSteps([]), []);
  });
});
