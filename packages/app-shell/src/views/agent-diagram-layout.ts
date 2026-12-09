import type {
  AgentDiagramBlock,
  AgentDiagramEdge,
  AgentDiagramNode,
} from '@obiter/contracts'

export interface PositionedNode {
  readonly node: AgentDiagramNode
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface MergedConnector {
  readonly id: string
  readonly to: string
  readonly label: string
  readonly notes: readonly string[]
  readonly evidenceIds: readonly string[]
}

export function truncateDiagramText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

const INCOMING_EDGE_LABELS = new Map<string, string>([
  ['applies', 'applied by'],
  ['distinguishes', 'distinguished by'],
  ['establishes', 'established by'],
  ['interprets', 'interpreted by'],
  ['refines', 'refined by'],
  ['overrules', 'overruled by'],
  ['doubts', 'doubted by'],
  ['follows', 'followed by'],
  ['cites', 'cited by'],
  ['explains', 'explained by'],
  ['considers', 'considered by'],
  ['approves', 'approved by'],
  ['disapproves', 'disapproved by'],
  ['modifies', 'modified by'],
])

function formatIncomingLabel(label: string): string {
  const lower = label.trim().toLowerCase()
  const mapped = INCOMING_EDGE_LABELS.get(lower)
  if (mapped) return mapped
  if (lower.startsWith('cites ')) {
    return `cited (${label.trim().slice(6)})`
  }
  return `${label} (citing)`
}

export function mergeConnectors(
  edges: readonly AgentDiagramEdge[],
  rootId?: string,
): MergedConnector[] {
  const byPeer = new Map<
    string,
    { edges: AgentDiagramEdge[]; labels: string[] }
  >()
  for (const edge of edges) {
    const incoming =
      rootId !== undefined && edge.to === rootId && edge.from !== rootId
    const peer = incoming ? edge.from : edge.to
    if (rootId !== undefined && peer === rootId) continue
    const label = incoming ? formatIncomingLabel(edge.label) : edge.label
    const existing = byPeer.get(peer)
    if (existing) {
      existing.edges.push(edge)
      existing.labels.push(label)
    } else {
      byPeer.set(peer, { edges: [edge], labels: [label] })
    }
  }
  const merged: MergedConnector[] = []
  for (const [to, entry] of byPeer) {
    const first = entry.edges[0]
    if (!first) continue
    const labels = [...new Set(entry.labels)]
    const notes = [
      ...new Set(
        entry.edges
          .map((edge) => edge.note?.trim() ?? '')
          .filter((note) => note.length > 0),
      ),
    ]
    const evidenceIds = [
      ...new Set(entry.edges.flatMap((edge) => edge.evidenceIds)),
    ]
    merged.push({
      id: first.id,
      to,
      label: labels.join(' · '),
      notes,
      evidenceIds,
    })
  }
  return merged
}

export function layoutDiagram(
  block: AgentDiagramBlock,
  groupFilter: string | null,
  fullHeight: boolean,
) {
  const rootNode = block.nodes[0]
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
  const viewW = fullHeight ? 900 : 600
  const busX = fullHeight ? 288 : 216
  const startY = Math.max(24, (viewH - totalH) / 2)

  const rootW = fullHeight ? 248 : 180
  const rootH = fullHeight ? 88 : 72
  const root: PositionedNode = {
    node: rootNode,
    x: 20,
    y: Math.max(28, startY + totalH / 2 - rootH / 2),
    w: rootW,
    h: rootH,
  }
  const targetX = fullHeight ? 472 : 330
  const targetW = fullHeight ? 408 : 250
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
