/**
 * Подписка на новые данные «Здоровья» есть только на iPhone
 * (healthBackground.ios.ts). На Android фоновое чтение Health Connect идёт
 * из общей фоновой задачи.
 */
export function watchHealthInBackground(): void {}
