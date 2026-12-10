/**
 * Waits for the text font, Inter loaded as "Atlassian Sans" (fonts/fonts.css),
 * for `ms` milliseconds at most.
 *
 * Forge sizes the panel's frame when its content changes, not when a web font
 * arrives late. Inter is wider than the system font shown before it, so text
 * that rewrapped after the first render was cut off at the bottom of the
 * panel. Waiting for the font first means the first measure is the right
 * one. A font that fails or never arrives does not hold the panel back.
 */
export function waitForTextFont(fonts: Pick<FontFaceSet, 'load'>, ms: number): Promise<void> {
  const loaded = fonts.load('14px "Atlassian Sans"').then(
    () => undefined,
    () => undefined,
  )
  const late = new Promise<void>((resolve) => setTimeout(resolve, ms))
  return Promise.race([loaded, late])
}
