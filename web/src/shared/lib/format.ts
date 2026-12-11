export function formatBytes(n: number) {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
  return `${(n / 1024 ** index).toFixed(1)} ${units[index]}`;
}
export function formatNumber(n: number) {
  return new Intl.NumberFormat().format(n);
}
