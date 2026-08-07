// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AboutModal } from './AboutModal'

describe('AboutModal', () => {
  afterEach(cleanup)

  it('renders product details and credits', () => {
    render(<AboutModal onClose={() => {}} />)
    expect(screen.getByText('Infinity Token Tracker')).toBeInTheDocument()
    expect(screen.getByText('Developed by Arun Inf')).toBeInTheDocument()
  })

  it('triggers onClose when close button is clicked', () => {
    const onClose = vi.fn()
    render(<AboutModal onClose={onClose} />)
    
    const closeBtn = screen.getByRole('button', { name: 'Close About' })
    fireEvent.click(closeBtn)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
