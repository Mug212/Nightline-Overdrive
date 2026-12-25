import { t } from '../ui/i18n';
import { iconPath, type IconName } from '../ui/icons';
import { ATLAS } from './cabinShaders';

/** What the middle screen says. */
export interface DashInfo {
  city: string;
  temp: string;
  sky: string;
  icon: IconName;
  clock: string;
}

const NUM = "'Barlow Condensed', 'Arial Narrow', sans-serif";
const TEXT = 'Overpass, Arial, sans-serif';

/** Paints everything on the displays that does not move. Black is transparent in effect, because the shader adds. */
export const paintDash = (canvas: HTMLCanvasElement, info: DashInfo): void => {
  const A = ATLAS;
  canvas.width = A.w;
  canvas.height = A.h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, A.w, A.h);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `600 196px ${NUM}`;
  for (let i = 0; i < 10; i++) g.fillText(String(i), (i + 0.5) * A.digitW, A.digitH - 12, A.digitW - 8);

  // The dials, in units of the panel's height.
  const U = A.dialH, X = (x: number): number => x * U, Y = (y: number): number => A.dialY + (1 - y) * U;
  g.font = `600 44px ${NUM}`;
  for (let i = 0; i <= 9; i++) {
    const k = i / 9;
    g.fillStyle = i > 7 ? '#ff6a55' : '#aeb9c8';
    g.fillText(String(i), (0.045 + 0.91 * k) * A.w, Y(0.865 - 0.16 * (k * 2 - 1) ** 2 - 0.19));
  }
  g.fillStyle = '#8d9bb0';
  g.textAlign = 'left';
  g.font = `700 32px ${TEXT}`;
  g.fillText(t('kmh'), X(1.66), Y(0.275));
  g.fillText(t('nitro'), X(0.11), Y(0.195));
  g.textAlign = 'right';
  g.fillText(t('body'), A.w - X(0.11), Y(0.195));
  g.strokeStyle = '#59636f';
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(X(0.325), Y(0.65), X(0.25), X(0.39), 14);
  g.stroke();

  // City, sky, temperature and the time.
  g.save();
  g.translate(0, A.infoY);
  g.beginPath();
  g.rect(0, 0, A.infoW, A.infoH);
  g.clip();
  g.textAlign = 'left';
  g.fillStyle = '#f1f6ff';
  let size = 66;
  do g.font = `700 ${size}px ${TEXT}`;
  while (g.measureText(info.city).width > A.infoW - 70 && (size -= 3) > 26);
  g.fillText(info.city, 40, 96);
  g.save();
  g.translate(34, 128);
  g.scale(6.2, 6.2);
  g.strokeStyle = '#ffa53c';
  g.lineWidth = 1.6;
  g.lineCap = g.lineJoin = 'round';
  g.stroke(new Path2D(iconPath(info.icon)));
  g.restore();
  g.fillStyle = '#f1f6ff';
  g.font = `600 142px ${NUM}`;
  g.fillText(info.temp || info.clock, 208, 262, A.infoW - 230);
  g.fillStyle = '#9fb2cc';
  g.font = `400 44px ${TEXT}`;
  g.fillText(info.sky, 40, 346, A.infoW - 70);
  if (info.temp) {
    g.fillStyle = '#d4ff3a';
    g.font = `600 96px ${NUM}`;
    g.fillText(info.clock, 40, 452);
  }
  g.restore();
};
