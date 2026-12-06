import { describe, expect, it } from 'vitest'
import { parseDownloadError } from './pluginDownload'

describe('parseDownloadError', () => {
  it('reads the extra bytes a download needs', () => {
    expect(parseDownloadError('plugin-download:need-space:3100000 not enough space')).toEqual({ kind: 'need-space', needed: 3_100_000 })
  })

  it('recognises a download no source could serve', () => {
    expect(parseDownloadError(new Error('plugin-download:unavailable: plugin file ui/app.js is unavailable'))).toEqual({ kind: 'unavailable' })
  })

  it('leaves other errors alone', () => {
    expect(parseDownloadError('Profile session is locked or has changed')).toBeNull()
  })
})
