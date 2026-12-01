// Lee temperatura y uptime del TEXTO que el operador pega desde la pantalla del equipo.
const num = (s: string) => parseFloat(String(s).replace(',', '.'));
const okTemp = (c: number) => Number.isFinite(c) && c > -20 && c < 130;

export function parseTemps(text: string): Record<string, number> {
  const t = String(text).slice(0, 50000);
  const temps: Record<string, number> = {};
  // "SlotA=50°  SlotB=°46  Slot D: 51 C"
  for (const m of t.matchAll(/Slot\s*([A-Z0-9])\s*[=:]?\s*°?\s*(-?\d{1,3}(?:[.,]\d+)?)/gi)) {
    const c = num(m[2]);
    if (okTemp(c)) temps[`Slot${m[1].toUpperCase()}`] = c;
  }
  if (Object.keys(temps).length) return temps;
  // "Temperature: 54.37 C" / "Temp = 52°" / "Temperatura 47.1 °C" / Fahrenheit
  const g = t.match(/temp(?:erature|eratura)?[^0-9\-\n]{0,25}(-?\d{1,3}(?:[.,]\d+)?)\s*(?:°|º|deg)?\s*([CF])?/i);
  if (g) {
    let c = num(g[1]);
    if ((g[2] || '').toUpperCase() === 'F') c = (c - 32) / 1.8;
    if (okTemp(c)) return { Temp: Math.round(c * 10) / 10 };
  }
  return {};
}

export function parseUptimeDays(text: string): number | null {
  const t = String(text).slice(0, 50000);
  let m: RegExpMatchArray | null;
  if ((m = t.match(/(\d+)\s*(?:d(?:ays?|ías?|ias?)?)\b[\s,]*(?:(\d{1,2}):(\d{2})(?::(\d{2}))?)?/i)) && /up\s*time|up\b|tiempo/i.test(t)) {
    return Math.round((+m[1] + +(m[2] || 0) / 24 + +(m[3] || 0) / 1440) * 100) / 100;
  }
  if ((m = t.match(/up\s*time[^0-9\n]{0,15}(\d{3,})\s*(?:s|sec|seconds|segundos)\b/i))) return Math.round((+m[1] / 86400) * 100) / 100;
  if ((m = t.match(/(\d+)\s*d\s*(\d+)\s*h(?:\s*(\d+)\s*m)?/i))) return Math.round((+m[1] + +m[2] / 24 + +(m[3] || 0) / 1440) * 100) / 100;
  if ((m = t.match(/up\s*time[^0-9\n]{0,15}(\d{1,5})(?!\d|:)/i))) return +m[1];
  return null;
}

export function parseStatus(text: string) {
  const temperatures = parseTemps(text);
  const vals = Object.values(temperatures);
  return { temperatures, temperature_c: vals.length ? Math.max(...vals) : null, uptime_days: parseUptimeDays(text) };
}
