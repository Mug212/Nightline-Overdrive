import type { Mission, Missions } from '../services/Missions';
import { fmt, t, type TextKey } from './i18n';
import { icon } from './icons';

const amount = (m: Mission, n: number): string => (m.km ? String(Math.floor(n / 100) / 10) : fmt(n));

export const missionText = (m: Mission): string => t(`m_${m.id}` as TextKey, { n: amount(m, m.goal), city: m.city });

/** The three missions of the day as rows, with how far each has come. */
export const missionRows = (missions: Missions): string =>
  missions.list
    .map((m, i) => {
      const done = missions.own.done[i]!, paid = missions.own.paid[i]!;
      const share = paid ? 1 : Math.min(1, done / m.goal);
      return `<li class="${paid ? 'done' : ''}"><i class="mark">${icon(paid ? 'check' : 'flag')}</i><p>${missionText(m)}</p>
        <span class="price">${icon('credits')}${fmt(m.pay)}</span>
        <em style="--k:${share.toFixed(3)}" role="img" aria-label="${t('missionAt', { have: amount(m, paid ? m.goal : done), goal: amount(m, m.goal) })}"></em>
        <small>${paid ? t('missionDone') : `${amount(m, done)} / ${amount(m, m.goal)}`}</small></li>`;
    })
    .join('');
