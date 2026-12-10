import '@obiter/test-dom'
import { describe, expect, it, vi } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { RedactionModelPicker } from './model-picker'

describe('RedactionModelPicker', () => {
  it('renders Litura 17M and Litura 32M without legacy Rampart and emits selection changes', () => {
    const onChange = vi.fn()
    render(<RedactionModelPicker value="litura-17m" onChange={onChange} />)

    const litura17 = screen.getByRole('radio', { name: /Litura 17M/i })
    const litura32 = screen.getByRole('radio', { name: /Litura 32M/i })
    expect(screen.queryByRole('radio', { name: /Rampart/i })).toBeNull()
    expect(litura17.getAttribute('aria-checked')).toBe('true')
    expect(litura32.getAttribute('aria-checked')).toBe('false')

    fireEvent.click(litura32)
    expect(onChange).toHaveBeenCalledWith('litura-32m')
  })
})
