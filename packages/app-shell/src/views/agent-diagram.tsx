import { useState } from 'react'
import type {
  AgentDiagramBlock,
  AgentDiagramNode,
  AgentSessionRun,
} from '@obiter/contracts'
import { Button } from '@obiter/ui'
import { EvidencePanel } from './agent-evidence-panel'

type DiagramRunContext = Pick<
  Extract<AgentSessionRun, { status: 'completed' }>,
  'id' | 'matterId' | 'evidence'
>

interface PositionedNode {
  readonly node: AgentDiagramNode
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function layoutDiagram(
  block: AgentDiagramBlock,
  groupFilter: string | null,
  fullHeight: boolean,
) {
  const incomingCounts = new Map<string, number>()
  for (const edge of block.edges) {
    incomingCounts.set(edge.to, (incomingCounts.get(edge.to) ?? 0) + 1)
  }
  const rootNode =
    block.nodes.find((node) => (incomingCounts.get(node.id) ?? 0) === 0) ??
    block.nodes[0]
  if (!rootNode) return null
  const otherNodes = block.nodes.filter(
    (node) =>
      node.id !== rootNode.id &&
      (groupFilter === null || node.group === groupFilter),
  )
  const rowH = fullHeight
    ? otherNodes.length > 10
      ? 48
      : 54
    : otherNodes.length > 9
      ? 38
      : 44
  const rowGap = fullHeight ? 10 : otherNodes.length > 9 ? 6 : 8
  const totalH =
    otherNodes.length * rowH + Math.max(0, otherNodes.length - 1) * rowGap
  const minViewH = fullHeight ? 560 : 420
  const viewH = Math.max(minViewH, totalH + 64)
  const viewW = fullHeight ? 840 : 580
  const busX = fullHeight ? 308 : 224
  const startY = Math.max(24, (viewH - totalH) / 2)

  const rootW = fullHeight ? 256 : 184
  const rootH = fullHeight ? 88 : 72
  const root: PositionedNode = {
    node: rootNode,
    x: 20,
    y: Math.max(28, startY + totalH / 2 - rootH / 2),
    w: rootW,
    h: rootH,
  }
  const targetX = fullHeight ? 412 : 300
  const targetW = fullHeight ? 404 : 248
  const targets: PositionedNode[] = otherNodes.map((node, index) => ({
    node,
    x: targetX,
    y: startY + index * (rowH + rowGap),
    w: targetW,
    h: rowH,
  }))
  const byId = new Map<string, PositionedNode>([
    [root.node.id, root],
    ...targets.map((item) => [item.node.id, item] as const),
  ])
  const visibleEdges = block.edges.filter(
    (edge) => byId.has(edge.from) && byId.has(edge.to),
  )
  return { root, targets, visibleEdges, byId, viewW, viewH, busX }
}

export function AgentDiagram({
  block,
  run,
  fullHeight = false,
}: {
  block: AgentDiagramBlock
  run: DiagramRunContext
  fullHeight?: boolean
}) {
  const groups = [
    ...new Set(
      block.nodes
        .map((node) => node.group)
        .filter((group): group is string => group !== undefined),
    ),
  ]
  const [groupFilter, setGroupFilter] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string>(
    block.nodes[1]?.id ?? block.nodes[0]?.id ?? '',
  )
  const [scale, setScale] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragOrigin, setDragOrigin] = useState<{ x: number; y: number } | null>(
    null,
  )

  const layout = layoutDiagram(block, groupFilter, fullHeight)
  if (!layout) return null
  const { root, targets, visibleEdges, byId, viewW, viewH, busX } = layout
  const selectedNode = byId.get(selectedId)?.node ?? root.node
  const selectedEdge = visibleEdges.find((edge) => edge.id === selectedId)
  const rootY = root.y + root.h / 2
  const edgeYs = visibleEdges
    .map((edge) => byId.get(edge.to))
    .filter((item): item is PositionedNode => item !== undefined)
    .map((item) => item.y + item.h / 2)

  const linkedEvidenceIds = new Set<string>()
  if (selectedEdge) {
    for (const id of selectedEdge.evidenceIds) linkedEvidenceIds.add(id)
  } else {
    if (selectedNode.target)
      linkedEvidenceIds.add(selectedNode.target.evidenceId)
    for (const edge of visibleEdges) {
      if (edge.from === selectedNode.id || edge.to === selectedNode.id) {
        for (const id of edge.evidenceIds) linkedEvidenceIds.add(id)
      }
    }
  }
  const linkedEvidence = run.evidence.filter((item) =>
    linkedEvidenceIds.has(item.evidenceId),
  )

  return (
    <section
      aria-label={block.title}
      className={
        fullHeight
          ? 'flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-surface'
          : 'flex flex-col overflow-hidden rounded-lg border border-line bg-surface'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="truncate text-meta font-medium text-ink">
            {block.title}
          </h3>
          <span className="rounded border border-line bg-bg px-1.5 py-0.5 font-mono text-caption text-muted">
            {`${block.nodes.length} nodes · ${block.edges.length} edges`}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="secondary"
            aria-label="Zoom in"
            onClick={() => setScale((value) => Math.min(2, value * 1.15))}
          >
            +
          </Button>
          <Button
            size="sm"
            variant="secondary"
            aria-label="Zoom out"
            onClick={() => setScale((value) => Math.max(0.5, value / 1.15))}
          >
            −
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setScale(1)
              setPan({ x: 0, y: 0 })
            }}
          >
            Reset
          </Button>
        </div>
      </div>

      {groups.length > 1 ? (
        <div
          role="group"
          aria-label="Filter diagram groups"
          className="flex flex-wrap gap-1 border-b border-line bg-bg px-3 py-1.5"
        >
          <button
            type="button"
            className={`rounded px-2 py-0.5 text-caption ${
              groupFilter === null
                ? 'bg-fill font-medium text-ink'
                : 'text-muted hover:text-ink'
            }`}
            onClick={() => setGroupFilter(null)}
          >
            All
          </button>
          {groups.map((group) => (
            <button
              key={group}
              type="button"
              className={`rounded px-2 py-0.5 text-caption ${
                groupFilter === group
                  ? 'bg-fill font-medium text-ink'
                  : 'text-muted hover:text-ink'
              }`}
              onClick={() => setGroupFilter(group)}
            >
              {group}
            </button>
          ))}
        </div>
      ) : null}

      <div
        className={
          fullHeight
            ? 'grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_320px]'
            : 'grid grid-cols-1 lg:grid-cols-[1fr_280px]'
        }
      >
        <div
          className={
            fullHeight
              ? 'relative min-h-[480px] flex-1 cursor-grab overflow-hidden bg-bg active:cursor-grabbing'
              : 'relative min-h-[340px] cursor-grab overflow-hidden bg-bg active:cursor-grabbing'
          }
          onWheel={
            fullHeight
              ? (event) => {
                  event.preventDefault()
                  const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08
                  setScale((value) =>
                    Math.min(2.5, Math.max(0.5, value * factor)),
                  )
                }
              : undefined
          }
          onMouseDown={(event) =>
            setDragOrigin({
              x: event.clientX - pan.x,
              y: event.clientY - pan.y,
            })
          }
          onMouseMove={(event) => {
            if (!dragOrigin) return
            setPan({
              x: event.clientX - dragOrigin.x,
              y: event.clientY - dragOrigin.y,
            })
          }}
          onMouseUp={() => setDragOrigin(null)}
          onMouseLeave={() => setDragOrigin(null)}
        >
          <svg
            role="img"
            aria-label={`${block.title} interactive diagram`}
            className={fullHeight ? 'h-full w-full' : 'h-[380px] w-full'}
            viewBox={`0 0 ${viewW} ${viewH}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <g transform={`translate(${pan.x}, ${pan.y}) scale(${scale})`}>
              {edgeYs.length > 0 ? (
                <>
                  <line
                    x1={root.x + root.w}
                    y1={rootY}
                    x2={busX}
                    y2={rootY}
                    stroke="var(--obiter-border-strong)"
                    strokeWidth={1.2}
                  />
                  <line
                    x1={busX}
                    y1={Math.min(rootY, ...edgeYs)}
                    x2={busX}
                    y2={Math.max(rootY, ...edgeYs)}
                    stroke="var(--obiter-border)"
                    strokeWidth={1.2}
                  />
                </>
              ) : null}

              {visibleEdges.map((edge) => {
                const target = byId.get(edge.to)
                if (!target) return null
                const targetY = target.y + target.h / 2
                const active = selectedId === edge.id || selectedId === edge.to
                return (
                  <g
                    key={edge.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedId(edge.id)}
                  >
                    <line
                      x1={busX}
                      y1={targetY}
                      x2={target.x - 2}
                      y2={targetY}
                      stroke={
                        active
                          ? 'var(--obiter-brand)'
                          : 'var(--obiter-border-strong)'
                      }
                      strokeWidth={active ? 1.8 : 1.1}
                    />
                    <text
                      x={busX + (fullHeight ? 50 : 36)}
                      y={targetY - 4}
                      textAnchor="middle"
                      fontSize={fullHeight ? 10 : 9}
                      fill={
                        active
                          ? 'var(--obiter-text)'
                          : 'var(--obiter-text-subtle)'
                      }
                      className="font-mono"
                    >
                      {truncate(edge.label, fullHeight ? 18 : 14)}
                    </text>
                  </g>
                )
              })}

              {[root, ...targets].map((item) => {
                const selected = selectedId === item.node.id
                return (
                  <g
                    key={item.node.id}
                    transform={`translate(${item.x}, ${item.y})`}
                    role="button"
                    tabIndex={0}
                    aria-label={item.node.label}
                    aria-pressed={selected}
                    className="cursor-pointer focus:outline-none"
                    onClick={() => setSelectedId(item.node.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setSelectedId(item.node.id)
                      }
                    }}
                  >
                    <rect
                      width={item.w}
                      height={item.h}
                      rx={7}
                      fill={
                        selected
                          ? 'var(--obiter-surface-raised)'
                          : 'var(--obiter-surface)'
                      }
                      stroke={
                        selected
                          ? 'var(--obiter-brand)'
                          : 'var(--obiter-border)'
                      }
                      strokeWidth={selected ? 1.6 : 1}
                    />
                    <text
                      x={12}
                      y={item.h > 60 ? 34 : item.h > 46 ? 21 : 18}
                      fontSize={fullHeight ? 12.5 : 11.5}
                      fontWeight={500}
                      fill="var(--obiter-text)"
                    >
                      {truncate(
                        item.node.label,
                        item.w > 340 ? 52 : item.w > 220 ? 34 : 22,
                      )}
                    </text>
                    {item.node.subtitle ? (
                      <text
                        x={12}
                        y={item.h > 60 ? 54 : item.h > 46 ? 38 : 32}
                        fontSize={fullHeight ? 10.5 : 9.5}
                        fill="var(--obiter-text-muted)"
                        className="font-mono"
                      >
                        {truncate(
                          item.node.subtitle,
                          item.w > 340 ? 56 : item.w > 220 ? 36 : 24,
                        )}
                      </text>
                    ) : null}
                  </g>
                )
              })}
            </g>
          </svg>
        </div>

        <aside
          aria-label="Diagram details"
          className={
            fullHeight
              ? 'flex min-h-0 flex-col gap-3 overflow-y-auto border-t border-line bg-surface p-4 lg:border-l lg:border-t-0'
              : 'flex flex-col gap-3 border-t border-line bg-surface p-3 lg:border-l lg:border-t-0'
          }
        >
          {selectedEdge ? (
            <>
              <div className="font-mono text-caption uppercase text-muted">
                {selectedEdge.label}
              </div>
              {selectedEdge.note ? (
                <p className="text-meta text-ink">{selectedEdge.note}</p>
              ) : null}
            </>
          ) : (
            <>
              {selectedNode.group ? (
                <div className="font-mono text-caption uppercase text-muted">
                  {selectedNode.group}
                </div>
              ) : null}
              <h4 className="text-meta font-medium text-ink">
                {selectedNode.label}
              </h4>
              {selectedNode.subtitle ? (
                <p className="text-caption text-muted">
                  {selectedNode.subtitle}
                </p>
              ) : null}
              {selectedNode.details && selectedNode.details.length > 0 ? (
                <ol className="flex flex-col gap-2 border-t border-line pt-2">
                  {selectedNode.details.map((detail, index) => (
                    <li key={index} className="text-caption">
                      <span className="font-medium text-ink">
                        {detail.badge ? `${detail.badge} ` : `${index + 1}. `}
                        {detail.label}
                      </span>
                      {detail.description ? (
                        <p className="mt-0.5 text-muted">
                          {detail.description}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : null}
            </>
          )}

          {linkedEvidence.length > 0 ? (
            <div className="flex flex-col gap-2 border-t border-line pt-2">
              {linkedEvidence.map((evidence) => (
                <EvidencePanel
                  key={evidence.evidenceId}
                  id={`diagram-evidence-${run.id}-${evidence.evidenceId}`}
                  matterId={run.matterId}
                  evidence={evidence}
                />
              ))}
            </div>
          ) : null}
        </aside>
      </div>
    </section>
  )
}
