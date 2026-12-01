/**
 * Hand the web view a JSON file to save, the way the credential export
 * always has: a Blob behind a temporary `<a download>`.
 */
export function downloadTextFile(name: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}
