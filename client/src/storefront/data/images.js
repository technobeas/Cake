/**
 * Editorial photography registry.
 * The photos are royalty-free Unsplash images used as placeholders for the
 * atelier's own product photography.
 */
export const photos = {
  tieredRoses: '1535254973040-607b474cb50d',
  chocolateDripWhite: '1541599468348-e96984315921',
  chocolateCake: '1578985545062-69928b1d9587',
  raspberrySlice: '1565958011703-44f9829ba187',
  tiramisu: '1571115177098-24ec42ed204d',
  confettiCake: '1464349095431-e9a21285b5f3',
  cookies: '1558961363-fa8fdf82db35',
  mintCupcakes: '1486427944299-d1955d23e34d',
  chocolateCupcake: '1587668178277-295251f900ce',
  pinkConeCake: '1621303837174-89787a7d4729',
  pinkCupcakes: '1563729784474-d77dbb933a9e',
  orangeMirror: '1542826438-bd32f43d626f',
  bakeryCounter: '1517433670267-08bbd4be890f',
  pinkDrip: '1558301211-0d8c8ddee6ec',
  pastryCase: '1568254183919-78a4f43a2877',
  berryTier: '1535141192574-5d4897c12636',
  blackForest: '1606890737304-57a1ca8a5b62',
}

export function photo(id, width = 1200, height) {
  const heightParam = height ? `&h=${height}` : ''
  return `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${width}&q=80${heightParam}`
}

export function photoSet(id, width = 1200) {
  return {
    src: photo(id, width),
    srcSet: `${photo(id, width / 2)} ${width / 2}w, ${photo(id, width)} ${width}w`,
  }
}
