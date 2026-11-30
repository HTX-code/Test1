import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

const EMPTY = Object.freeze({ operator: null, policy: '', consent: '', contactEnabled: false, consentVersion: null });
const OPERATOR_TYPES = ['company', 'entrepreneur', 'self-employed'];

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  const normalized = value.trim();
  return normalized.length > max ? '' : normalized;
}

function readOperator(value) {
  if (!value || !OPERATOR_TYPES.includes(value.type)) throw new Error('Operator type');
  const operator = {
    type: value.type,
    name: cleanText(value.name, 240),
    inn: cleanText(value.inn, 12),
    registrationNumber: cleanText(value.registrationNumber, 15),
    address: cleanText(value.address, 400),
    email: cleanText(value.email, 180)
  };
  const company = operator.type === 'company';
  const registered = operator.type !== 'self-employed';
  const innShape = company ? /^\d{10}$/ : /^\d{12}$/;
  const registrationShape = company ? /^\d{13}$/ : /^\d{15}$/;
  if (!operator.name || !innShape.test(operator.inn) ||
      (registered && (!operator.address || !registrationShape.test(operator.registrationNumber))) ||
      !/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(operator.email)) throw new Error('Operator details');
  if (!registered) operator.registrationNumber = '';
  return Object.freeze(operator);
}

export async function loadPrivacy(file) {
  if (!file) return EMPTY;
  try {
    if (!isAbsolute(file)) throw new Error('Absolute path required');
    const source = await readFile(file, 'utf8');
    if (source.length > 160_000) throw new Error('Document too large');
    const input = JSON.parse(source.replace(/^\uFEFF/, ''));
    const operator = readOperator(input.operator);
    const policy = cleanText(input.policy, 60_000);
    const consent = cleanText(input.consent, 24_000);
    const contactEnabled = input.contactEnabled === true && Boolean(policy && consent);
    if (input.contactEnabled === true && !contactEnabled) {
      console.warn('[privacy] Приём закрыт: нужен текст политики и отдельного согласия.');
    }
    const consentVersion = contactEnabled
      ? createHash('sha256').update(JSON.stringify({ operator, policy, consent })).digest('hex')
      : null;
    return Object.freeze({ operator, policy, consent, contactEnabled, consentVersion });
  } catch {
    console.warn('[privacy] Приём закрыт: не удалось прочитать или проверить настройки.');
    return EMPTY;
  }
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

const POLICY_TITLE = 'Политика обработки персональных данных';
const CONSENT_TITLE = 'Согласие на обработку персональных данных';

export function renderPrivacyPage(kind, config) {
  const isConsent = kind === 'consent';
  const title = isConsent ? CONSENT_TITLE : POLICY_TITLE;
  const documentText = isConsent ? config.consent : config.policy;
  const operator = config.operator;
  const details = operator ? [
    ['Оператор', operator.name],
    ['ИНН', operator.inn],
    [operator.type === 'entrepreneur' ? 'ОГРНИП' : 'ОГРН', operator.registrationNumber],
    ['Адрес', operator.address],
    ['Электронная почта', operator.email]
  ].filter(([, value]) => value).map(([label, value]) =>
    '<div><dt>' + label + '</dt><dd>' + esc(value) + '</dd></div>').join('') : '';
  const content = documentText
    ? '<div class="legal-document">' + esc(documentText) + '</div>'
    : '<p>Документ не опубликован. Форма обратной связи отключена.</p>';
  const notice = !isConsent
    ? '<section class="legal-technical"><h2>Технические файлы cookie</h2><p>Витрина не устанавливает файлы cookie для аналитики или рекламы. При входе в административную панель сайт использует файл cookie для сессии. Внешние площадки открываются по ссылкам и обрабатывают данные по своим правилам.</p></section>'
    : '';
  return '<!doctype html><html lang="ru"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + title + '</title><link rel="stylesheet" href="/css/editorial.css"></head><body>' +
    '<header class="header"><div class="container header-inner"><a href="/" class="text-link">На главную</a>' +
    '<a href="/contacts.html" class="text-link">Контакты</a></div></header>' +
    '<main class="container legal-page"><h1>' + title + '</h1>' +
    (details ? '<dl class="legal-operator">' + details + '</dl>' : '') + content + notice + '</main>' +
    '<footer class="footer"><div class="container legal-footer"><a href="/privacy.html">' +
    POLICY_TITLE + '</a>' + (config.consent ? ' <a href="/consent.html">' + CONSENT_TITLE + '</a>' : '') +
    '</div></footer></body></html>';
}
