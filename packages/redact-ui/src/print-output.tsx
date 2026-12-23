import { useEffect, useRef, useState } from 'react'
import { Button } from '@obiter/ui'
import { Printer } from '@obiter/ui/icons'
import { printPdfBlob, type PrintPdfOptions } from './print-pdf'

const UNSUPPORTED_MESSAGE =
  'Printing is not supported in this browser. Download the PDF to print it.'
const FAILED_MESSAGE =
  'The PDF could not be printed. Download the PDF to print it.'

export function PrintOutput({
  ready,
  getBlob,
  printOptions,
}: {
  ready: boolean
  getBlob: () => Blob | null
  printOptions?: Omit<PrintPdfOptions, 'signal'>
}) {
  const [printing, setPrinting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const activeAbort = useRef<AbortController | null>(null)
  const activeCleanup = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      activeAbort.current?.abort()
      activeAbort.current = null
      activeCleanup.current?.()
      activeCleanup.current = null
    }
  }, [])

  async function handlePrint() {
    const blob = getBlob()
    if (!blob || printing) return
    activeCleanup.current?.()
    activeCleanup.current = null
    const controller = new AbortController()
    activeAbort.current = controller
    setError(null)
    setPrinting(true)
    try {
      const outcome = await printPdfBlob(blob, {
        ...printOptions,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      if (outcome.status === 'printed') {
        activeCleanup.current = outcome.cleanup
      } else if (outcome.status === 'unsupported') {
        setError(UNSUPPORTED_MESSAGE)
      } else if (outcome.status === 'failed') {
        setError(FAILED_MESSAGE)
      }
    } finally {
      if (activeAbort.current === controller) {
        activeAbort.current = null
      }
      if (!controller.signal.aborted) {
        setPrinting(false)
      }
    }
  }

  return (
    <>
      <Button
        variant="secondary"
        loading={printing}
        disabled={!ready || printing}
        aria-label="Print PDF"
        onClick={() => void handlePrint()}
        iconStart={<Printer size={16} aria-hidden="true" />}
      >
        Print PDF
      </Button>
      {printing ? (
        <span className="sr-only" role="status">
          Preparing PDF for printing…
        </span>
      ) : null}
      {error ? (
        <span className="text-caption text-danger" role="alert">
          {error}
        </span>
      ) : null}
    </>
  )
}
