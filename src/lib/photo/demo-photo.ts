// Drawn stand-in photos for simulated demo players (no real people, no stock images).
import { canvasToBlob } from './process';

const palettes = [
	['#2b6cb0', '#90cdf4', '#f6e05e'],
	['#2f855a', '#9ae6b4', '#fbd38d'],
	['#c05621', '#fbd38d', '#2c5282'],
	['#6b46c1', '#d6bcfa', '#f687b3'],
	['#b83280', '#fed7e2', '#38b2ac'],
	['#2c7a7b', '#b2f5ea', '#f6ad55']
];

export async function demoPhoto(label: string, seed: number, size = 800): Promise<{ image: Blob; judge: string }> {
	const c = document.createElement('canvas');
	c.width = c.height = size;
	const ctx = c.getContext('2d')!;
	const [a, b, d] = palettes[seed % palettes.length];
	const g = ctx.createLinearGradient(0, 0, 0, size);
	g.addColorStop(0, b);
	g.addColorStop(0.62, b);
	g.addColorStop(0.62, a);
	g.addColorStop(1, a);
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, size, size);
	// sun and hills
	ctx.fillStyle = d;
	ctx.beginPath();
	ctx.arc(size * (0.25 + (seed % 5) * 0.12), size * 0.28, size * 0.11, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = 'rgba(0,0,0,0.18)';
	ctx.beginPath();
	ctx.moveTo(0, size * 0.66);
	for (let x = 0; x <= size; x += size / 8) ctx.lineTo(x, size * (0.58 + 0.06 * Math.sin(x / 90 + seed)));
	ctx.lineTo(size, size);
	ctx.lineTo(0, size);
	ctx.fill();
	ctx.fillStyle = 'rgba(255,255,255,0.92)';
	ctx.font = `700 ${Math.round(size * 0.05)}px 'Helvetica Neue', Helvetica, Arial, sans-serif`;
	ctx.textAlign = 'center';
	const words = label.split(' ');
	const lines: string[] = [];
	let cur = '';
	for (const w of words) {
		if ((cur + ' ' + w).trim().length > 22) {
			lines.push(cur.trim());
			cur = w;
		} else cur += ' ' + w;
	}
	if (cur.trim()) lines.push(cur.trim());
	lines.slice(0, 3).forEach((l, i) => ctx.fillText(l, size / 2, size * 0.8 + i * size * 0.065));
	ctx.font = `500 ${Math.round(size * 0.032)}px 'Helvetica Neue', Helvetica, Arial, sans-serif`;
	ctx.fillText('demo photo', size / 2, size * 0.96);
	const image = await canvasToBlob(c);
	const judge = c.toDataURL('image/jpeg', 0.6).split(',')[1] ?? '';
	return { image, judge };
}
