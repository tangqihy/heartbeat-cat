function achievementIconMarkup(value) {
  const valid = typeof value === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  return valid
    ? `<img class="pixel-badge" src="${value}" alt="" width="40" height="40">`
    : '<span class="pixel-badge pixel-badge-fallback" aria-hidden="true"></span>'
}
