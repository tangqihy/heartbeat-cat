const gameIcons = new Set([
  'hat', 'glasses', 'scarf', 'accessory', 'color', 'keyboard', 'mouse',
  'box-wooden', 'box-iron', 'box-golden', 'box-magic', 'box-legend',
  'order_crystal', 'creation_shard', 'passion_spark', 'info_fragment', 'social_spark',
  'token', 'gift', 'fish', 'paw', 'heart', 'cat', 'task', 'trophy', 'bag',
])

function gameIcon(name, size = 16) {
  const key = gameIcons.has(name) ? name : 'bag'
  return `<img class="game-icon" src="../branding/items/${key}.png" width="${size}" height="${size}" alt="">`
}

function boxIcon(type, size = 16) {
  return gameIcon(gameIcons.has('box-' + type) ? 'box-' + type : 'box-wooden', size)
}
