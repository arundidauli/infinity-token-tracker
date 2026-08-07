import { useEffect } from 'react'

import { version } from '../../package.json'
import { FlameMark } from './FlameMark'
import { BUILD_STAMP } from '../lib/build'

export function AboutModal({ socials, onClose }: { socials?: any[]; onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div className="about-modal-backdrop" onClick={onClose}>
      <div
        className="about-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-modal-title"
        onClick={event => event.stopPropagation()}
        style={{ width: '400px', maxWidth: '90%' }}
      >
        <button className="about-modal-close" type="button" aria-label="Close About" onClick={onClose}>×</button>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '24px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
            <span className="about-modal-logo" aria-hidden="true" style={{ marginBottom: '8px' }}><FlameMark size={64} /></span>
            <div className="about-modal-name" id="about-modal-title" style={{ fontSize: '20px', fontWeight: 'bold', color: '#fff' }}>Infinity Token Tracker</div>
            <div className="about-modal-version" style={{ fontSize: '14px', color: '#999' }}>v{version}</div>
            <div className="about-modal-build" style={{ fontSize: '11px', color: '#555', fontFamily: 'monospace' }}>{BUILD_STAMP}</div>
            <div className="about-modal-tagline" style={{ fontSize: '13px', color: '#ccc', marginTop: '12px', lineHeight: '1.4', maxWidth: '300px' }}>
              Know where every token goes, across every AI coding tool.
            </div>
          </div>
          <div className="about-modal-credit" style={{ borderTop: '1px solid #333', marginTop: '24px', paddingTop: '16px', width: '100%', fontSize: '12px', color: '#777' }}>
            Developed by Arun Inf
          </div>
        </div>
      </div>
    </div>
  )
}
