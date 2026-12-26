/** The designs that run on the one backend. The folder is a workspace that Vite can build. */
export const DESIGNS = [
  { id: 'grey', name: 'Grey design', folder: 'web-grey', touches: /^web-grey\// },
  { id: 'lamp', name: 'Lamp design', folder: 'web-lamp', touches: /^web-lamp\// },
  { id: 'app', name: 'The app’s own design', folder: 'web', touches: /^web\/src\/(?:(?:screens|components)\/|style)/ },
]

/**
 * Which designs a pull request touches, by the files GitHub says it changes.
 *
 * @param {{ filename: string, previous_filename?: string }[]} files
 */
export function designsIn(files) {
  const names = files.flatMap(({ filename, previous_filename: before }) => (before ? [filename, before] : [filename]))
  return DESIGNS.filter(({ touches }) => names.some((name) => touches.test(name))).map(({ id }) => id)
}

/** @param {string} id */
export const designCalled = (id) => DESIGNS.find((design) => design.id === id)
