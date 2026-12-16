const items = import.meta.glob<string>(
  '../../../clients/windows/src/renderer/branding/items/*.png',
  { eager: true, import: 'default', query: '?url' },
)
const urls = new Map(Object.entries(items).map(([file, url]) => [file.split('/').pop()?.replace(/\.png$/, ''), url]))

export function gameIcon(name: string) {
  return urls.get(name) ?? urls.get('bag')
}
